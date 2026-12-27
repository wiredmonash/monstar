import { OAuth2Client } from 'google-auth-library';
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
  static DELETION_GRACE_PERIOD = 7 * 24 * 60 * 60 * 1000; // 7 days

  /**
   * Authenticates a new or existing user with Google OAuth
   */
  static googleAuthenticate = async (idToken: string) => {
    const ticket = await googleClient.verifyIdToken({
      idToken: idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload?.email) {
      throw new Error403Forbidden(
        'Only students with a valid Monash email can log in.'
      );
    }
    const { email, name, picture, sub } = payload; // eslint-disable-line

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

    // Signing in within the grace period undoes a deletion
    if (user.deletedAt) {
      await UserRepository.restoreById(user._id);
      user.deletedAt = null;
      // The account's reviews came back with it, so another unit may lead now
      await TagManager.updateMostReviewsTag(1);
    }

    const accessToken = TokenProvider.generateAccessToken(user._id, user.admin);
    const refreshToken = TokenProvider.generateRefreshToken();
    const hashedRefreshToken = TokenProvider.hashRefreshToken(refreshToken);
    const refreshTokenExpiry = new Date(
      Date.now() + TokenProvider.REFRESH_TOKEN_EXPIRY
    );
    await UserRepository.updateRefreshToken(
      user._id,
      hashedRefreshToken,
      refreshTokenExpiry
    );

    return { accessToken, refreshToken, user };
  };

  /**
   * Rotate and create new access token and refresh token for a user
   */
  static refreshUserToken = async (refreshToken: string) => {
    const hashedRefreshToken = TokenProvider.hashRefreshToken(refreshToken);
    const user =
      await UserRepository.findByHashedRefreshToken(hashedRefreshToken);
    if (!user) {
      throw new Error403Forbidden('Invalid or expired refresh token');
    }

    const newAccessToken = TokenProvider.generateAccessToken(
      user._id,
      user.admin
    );
    const newRefreshToken = TokenProvider.generateRefreshToken();
    const newHashedRefreshToken =
      TokenProvider.hashRefreshToken(newRefreshToken);
    const newRefreshTokenExpiry = new Date(
      Date.now() + TokenProvider.REFRESH_TOKEN_EXPIRY
    );
    await UserRepository.updateRefreshToken(
      user._id,
      newHashedRefreshToken,
      newRefreshTokenExpiry
    );

    return { newAccessToken, newRefreshToken };
  };

  /**
   * Invalidates the refresh token to logout a user
   */
  static invalidateRefreshToken = async (userId: Id) => {
    await UserRepository.invalidateRefreshToken(userId);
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

    // Soft delete: purgeDeletedUsers hard-deletes it after the grace period
    await UserRepository.softDeleteById(targetUser._id);

    // The account's reviews went with it, so another unit may lead now
    await TagManager.updateMostReviewsTag(1);
  };

  /**
   * Hard-delete accounts whose grace period has passed (run daily by Vercel cron)
   */
  static purgeDeletedUsers = async () => {
    const cutoff = new Date(Date.now() - this.DELETION_GRACE_PERIOD);
    const users = await UserRepository.findDeletedBefore(cutoff);
    let purged = 0;
    for (const user of users) {
      try {
        // findOneAndDelete fires the user model's cascade hook (reviews, marks,
        // course plans, notifications, avatar and reaction counts)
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
    username?: string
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

    if (!username)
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
