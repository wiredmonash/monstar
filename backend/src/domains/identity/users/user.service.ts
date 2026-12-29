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
    const { email, picture, sub } = payload;

    const isStudentEmail = this.STUDENT_EMAIL_REGEX.test(email);
    const isStaffEmail = this.STAFF_EMAIL_REGEX.test(email);
    if (!isStudentEmail && !isStaffEmail) {
      throw new Error403Forbidden(
        'Only students with a valid Monash email can log in.'
      );
    }

    let user = await UserRepository.findByEmailOrGoogleId(email, sub);

    // When an overlapping sign-in took the username first, look for the account
    // again, because that sign-in may have been for this same person.
    while (!user) {
      // An authcate, or the first name of a staff member
      const defaultUsername = email.split(isStudentEmail ? '@' : '.')[0];

      const username = await this.findFreeUsername(defaultUsername);
      if (username !== defaultUsername)
        user = await UserRepository.findByEmailOrGoogleId(email, sub);

      user ??= await UserRepository.create({
        email: email,
        username,
        profileImg: picture,
        isGoogleUser: true,
        googleID: sub,
        verified: true,
      }).catch((error) => {
        if (!error.keyPattern?.username) throw error;
        return UserRepository.findByEmailOrGoogleId(email, sub);
      });
    }

    if (!user.isGoogleUser) {
      throw new Error409Conflict(
        'Account already exists as non-Google account.'
      );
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
   * Gives the name itself, or the name with the first free number from 2 up
   */
  static findFreeUsername = async (name: string) => {
    let username = name;
    for (let n = 2; await UserRepository.isUsernameTaken(username); n++)
      username = `${name}${n}`;
    return username;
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

    // Deletion goes through findOneAndDelete so the user model's cascade hook
    // fires (removes reviews, notifications, avatar and reaction counts).
    await UserRepository.deleteById(targetUser._id);

    // The account's reviews went with it, so another unit may lead now
    await TagManager.updateMostReviewsTag(1);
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

    const existing = await UserRepository.findByUsername(trimmed);
    if (existing && existing._id.toString() !== targetUser._id.toString())
      throw new Error409Conflict(`Username '${trimmed}' is already taken`);

    targetUser.username = trimmed;
    await targetUser.save().catch((error) => {
      // An overlapping request took the username after the check above
      if (error.code === 11000)
        throw new Error409Conflict(`Username '${trimmed}' is already taken`);
      throw error;
    });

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
