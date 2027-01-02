import crypto from 'node:crypto';

import { gaxios, OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';

import TagManager from '@domains/academics/units/tag.service';
import { destroyByUrl } from '@infrastructure/storage/cloudinary';
import {
  Error400BadRequest,
  Error401NotAuthorized,
  Error403Forbidden,
  Error404NotFound,
  Error409Conflict,
} from '@shared/errors/errors';
import type { Id } from '@shared/types';
import { getErrorMessage } from '@shared/utilities/getErrorMessage';

import TokenProvider from './token.service';
import UserRepository from './user.repository';

const googleClient = new OAuth2Client();

class UserService {
  static STUDENT_EMAIL_REGEX = /^[a-zA-Z]{4}\d{4}@student\.monash\.edu$/;
  static STAFF_EMAIL_REGEX = /^[a-zA-Z]+\.[a-zA-Z]+@monash\.edu$/;
  static DELETION_GRACE_PERIOD = 7 * 24 * 60 * 60 * 1000;

  /**
   * Authenticates a new or existing user with Google OAuth
   */
  static googleAuthenticate = async (idToken: string, secret = '') => {
    const ticket = await googleClient
      .verifyIdToken({
        idToken: idToken,
        audience: process.env.GOOGLE_CLIENT_ID,
      })
      .catch((error: unknown) => {
        if (error instanceof gaxios.GaxiosError) throw new Error(error.message);
        throw new Error401NotAuthorized('Invalid or expired Google token');
      });
    const payload = ticket.getPayload();
    if (!payload?.email) {
      throw new Error403Forbidden(
        'Only students with a valid Monash email can log in.'
      );
    }
    const { email, picture, sub, nonce } = payload;

    const fingerprint = crypto
      .createHash('sha256')
      .update(secret)
      .digest('base64url');
    if (nonce && nonce.split('.')[1] !== fingerprint) {
      throw new Error403Forbidden('This sign-in belongs to another browser.');
    }

    const isStudentEmail = this.STUDENT_EMAIL_REGEX.test(email);
    const isStaffEmail = this.STAFF_EMAIL_REGEX.test(email);
    if (!isStudentEmail && !isStaffEmail) {
      throw new Error403Forbidden(
        'Only students with a valid Monash email can log in.'
      );
    }

    let user = await UserRepository.findByEmailOrGoogleId(email, sub);

    if (!user) {
      let authcate;
      if (isStudentEmail) authcate = email.split('@')[0];
      else if (isStaffEmail) authcate = email.split('.')[0];

      user = await UserRepository.create({
        email: email,
        username: authcate,
        profileImg: picture,
        isGoogleUser: true,
        googleID: sub,
        verified: true,
      });
    }

    if (!user.isGoogleUser) {
      throw new Error409Conflict(
        'Account already exists as non-Google account.'
      );
    }

    if (user.deletedAt) {
      await UserRepository.restoreById(user._id);
      user.deletedAt = null;
      await TagManager.updateMostReviewsTag(1);
    }

    const accessToken = TokenProvider.generateAccessToken(user._id, user.admin);
    const session = TokenProvider.generateRefreshToken(user._id);
    await UserRepository.addSession(
      user._id,
      session.sessionId,
      TokenProvider.hashRefreshToken(session.secret),
      new Date(Date.now() + TokenProvider.REFRESH_TOKEN_EXPIRY)
    );

    return { accessToken, refreshToken: session.token, user };
  };

  /**
   * Swap a refresh token for the next one, with a new access token
   */
  static refreshUserToken = async (refreshToken: string) => {
    const session = TokenProvider.parseRefreshToken(refreshToken);
    const nextSecret = TokenProvider.nextSecret(session.secret);
    const tokenHash = TokenProvider.hashRefreshToken(session.secret);
    const swap = [
      tokenHash,
      TokenProvider.hashRefreshToken(nextSecret),
      new Date(Date.now() + TokenProvider.REFRESH_TOKEN_EXPIRY),
    ] as const;

    let user = await UserRepository.rotateSession(session, ...swap);
    if (!session.userId)
      user ??= await UserRepository.moveOldSession(session.sessionId, ...swap);
    user ??= await UserRepository.findByReplacedToken(
      session,
      tokenHash,
      new Date(Date.now() - TokenProvider.REFRESH_TOKEN_OVERLAP)
    );
    if (!user) {
      await UserRepository.endSession(session);
      throw new Error403Forbidden('Invalid or expired refresh token');
    }

    return {
      newAccessToken: TokenProvider.generateAccessToken(user._id, user.admin),
      newRefreshToken: TokenProvider.formatRefreshToken(
        user._id,
        session.sessionId,
        nextSecret
      ),
    };
  };

  /**
   * Log out one device, or every device of the user
   */
  static logout = async (
    userId: Id,
    refreshToken?: string,
    everywhere = false
  ) => {
    if (everywhere) await UserRepository.endAllSessions(userId);
    if (everywhere || !refreshToken) return;

    const session = TokenProvider.parseRefreshToken(refreshToken);
    await UserRepository.endSession(session);
    if (!session.userId)
      await UserRepository.endOldSession(
        TokenProvider.hashRefreshToken(session.secret)
      );
  };

  /**
   * Validates user using access token
   */
  static validate = async (accessToken: string) => {
    let decoded: TokenPayload;
    try {
      decoded = jwt.verify(
        accessToken,
        process.env.JWT_SECRET as string
      ) as TokenPayload;
    } catch {
      // A 401 makes the client refresh the session
      throw new Error401NotAuthorized('Token is not valid');
    }
    const user = await UserRepository.findById(decoded.id);
    if (!user) throw new Error404NotFound('User not found');
    return user;
  };

  /**
   * Gets a user by username
   */
  static getByUsername = async (username: string) => {
    const user = await UserRepository.findByUsername(username);
    if (!user) throw new Error404NotFound('User not found');
    return user;
  };

  /**
   * Get all users (admin only; used for API testing)
   */
  static getAllUsers = async () => {
    return await UserRepository.findAll();
  };

  /**
   * Delete a user (only the user themselves or an admin may delete)
   */
  static deleteUser = async (
    requestingUserId: string,
    targetUserId: string
  ) => {
    const requestingUser = await UserRepository.findById(requestingUserId);
    if (!requestingUser)
      throw new Error404NotFound('Requesting user not found');

    const targetUser = await UserRepository.findById(targetUserId);
    if (!targetUser) throw new Error404NotFound('Target user not found');

    const isSameUser =
      requestingUser._id.toString() === targetUser._id.toString();
    if (!isSameUser && !requestingUser.admin)
      throw new Error403Forbidden(
        'You are not authorised to delete this account'
      );

    await UserRepository.softDeleteById(targetUser._id);

    // The account's reviews went with it, so another unit may lead now
    await TagManager.updateMostReviewsTag(1);
  };

  static purgeDeletedUsers = async () => {
    const cutoff = new Date(Date.now() - this.DELETION_GRACE_PERIOD);
    const users = await UserRepository.findDeletedBefore(cutoff);
    let purged = 0;
    for (const user of users) {
      try {
        await UserRepository.deleteById(user._id);
        purged++;
      } catch (error) {
        console.error(
          `[User] Failed to purge ${user._id}:`,
          getErrorMessage(error)
        );
      }
    }
    return { purged, failed: users.length - purged };
  };

  /**
   * Update a user's username (only the user themselves or an admin may update)
   */
  static updateUser = async (
    requestingUserId: string,
    targetUserId: string,
    username?: unknown
  ) => {
    const requestingUser = await UserRepository.findById(requestingUserId);
    if (!requestingUser)
      throw new Error404NotFound('Requesting user not found');

    const targetUser = await UserRepository.findById(targetUserId);
    if (!targetUser) throw new Error404NotFound('Target user not found');

    const isSameUser =
      requestingUser._id.toString() === targetUser._id.toString();
    if (!isSameUser && !requestingUser.admin)
      throw new Error403Forbidden(
        'You are not authorised to update user details'
      );

    if (typeof username !== 'string' || !username)
      throw new Error400BadRequest('Username is required to update');

    const trimmed = username.trim();
    if (trimmed.length < 3 || trimmed.length > 20)
      throw new Error400BadRequest(
        'Username must be between 3 and 20 characters'
      );

    if (await UserRepository.usernameTakenByOther(trimmed, targetUser._id))
      throw new Error409Conflict(`Username '${trimmed}' is already taken`);

    targetUser.username = trimmed;
    await targetUser.save();

    return targetUser;
  };

  /**
   * Uploads user avatar to cloudinary
   */
  static uploadAvatar = async (userId: Id, avatarUrl: string) => {
    const user = await UserRepository.findById(userId);
    if (!user) throw new Error404NotFound('User not found');

    if (user.profileImg) {
      try {
        await destroyByUrl(user.profileImg, 'user_avatars');
      } catch (error) {
        console.error('Failed to delete old avatar:', getErrorMessage(error));
      }
    }

    const updatedUser = await UserRepository.updateProfileImage(
      userId,
      avatarUrl
    );
    if (!updatedUser) throw new Error404NotFound('User not found');

    return updatedUser;
  };
}

export default UserService;
