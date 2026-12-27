import crypto from 'node:crypto';

import { Error403Forbidden } from '@shared/errors/errors';
import asyncHandler from '@shared/utilities/asyncHandler';

import TokenProvider from './token.service';
import UserService from './user.service';

class UserController {
  /**
   * Get current user
   */
  static me = asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user)
      return res.status(404).json({ message: 'User context not found' });
    return res.status(200).json(user);
  });

  /**
   * Get user by username
   */
  static getByUsername = asyncHandler(async (req, res) => {
    const { username } = req.params;
    const user = await UserService.getByUsername(username);
    return res.status(200).json(user);
  });

  /**
   * Get all users (admin only; used for API testing)
   */
  static getAllUsers = asyncHandler(async (_req, res) => {
    const users = await UserService.getAllUsers();
    return res.status(200).json(users);
  });

  /**
   * Update a user's username (self or admin)
   */
  static updateUser = asyncHandler(async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: 'You are not authenticated' });
    }
    const { username } = req.body;
    const user = await UserService.updateUser(
      req.user.id,
      req.params.userId,
      username
    );
    return res.status(200).json({
      message: 'User details successfully updated',
      username: user.username,
    });
  });

  /**
   * Delete a user account (self or admin)
   */
  static deleteUser = asyncHandler(async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: 'You are not authenticated' });
    }
    await UserService.deleteUser(req.user.id, req.params.userId);
    return res.status(200).json({ message: 'User successfully deleted' });
  });

  /**
   * Purge accounts past the deletion grace period (Vercel cron only)
   */
  static purgeDeletedUsers = asyncHandler(async (req, res) => {
    // Vercel cron sends `Authorization: Bearer $CRON_SECRET`
    const secret = process.env.CRON_SECRET;
    const sent = req.headers.authorization ?? '';
    const hash = (v: string) => crypto.createHash('sha256').update(v).digest();
    if (
      !secret ||
      !crypto.timingSafeEqual(hash(sent), hash(`Bearer ${secret}`))
    )
      throw new Error403Forbidden('Invalid cron secret');

    const result = await UserService.purgeDeletedUsers();
    return res.status(200).json(result);
  });

  /**
   * Login/sign up with google oauth
   */
  static authenticateWithGoogle = asyncHandler(async (req, res) => {
    const { idToken } = req.body;

    const { accessToken, refreshToken, user } =
      await UserService.googleAuthenticate(idToken);

    return res
      .cookie('access_token', accessToken, {
        httpOnly: true,
        sameSite: 'strict',
        secure: true,
        maxAge: TokenProvider.ACCESS_TOKEN_EXPIRY,
      })
      .cookie('refresh_token', refreshToken, {
        httpOnly: true,
        sameSite: 'strict',
        secure: true,
        maxAge: TokenProvider.REFRESH_TOKEN_EXPIRY,
      })
      .status(200)
      .json({ message: 'Login successful', data: user });
  });

  /**
   * Refreshes tokens
   */
  static refresh = asyncHandler(async (req, res) => {
    const { refresh_token } = req.cookies;
    if (!refresh_token) {
      return res.status(401).json({ error: 'No refresh token provided' });
    }

    const { newAccessToken, newRefreshToken } =
      await UserService.refreshUserToken(refresh_token);

    res
      .cookie('access_token', newAccessToken, {
        httpOnly: true,
        sameSite: 'strict',
        secure: true,
        maxAge: TokenProvider.ACCESS_TOKEN_EXPIRY,
      })
      .cookie('refresh_token', newRefreshToken, {
        httpOnly: true,
        sameSite: 'strict',
        secure: true,
        maxAge: TokenProvider.REFRESH_TOKEN_EXPIRY,
      })
      .status(200)
      .json({ message: 'Token refreshed successfully' });
  });

  /**
   * Logs out a user
   */
  static logout = asyncHandler(async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: 'You are not authenticated' });
    }
    await UserService.invalidateRefreshToken(req.user.id);

    res.clearCookie('access_token', {
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
    });
    res.clearCookie('refresh_token', {
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
    });

    return res.status(200).json({ message: 'Logged out successfully' });
  });

  /**
   * Validates user session
   */
  static validate = asyncHandler(async (req, res) => {
    const { access_token: accessToken, refresh_token: refreshToken } =
      req.cookies;
    // Signed out, not expired. A 401 would make the client try to refresh.
    if (!accessToken && !refreshToken)
      return res.status(200).json({ message: 'Not authenticated', data: null });
    if (!accessToken)
      return res.status(401).json({ message: 'Not authenticated' });

    const user = await UserService.validate(accessToken);

    return res.status(200).json({ message: 'Authenticated', data: user });
  });

  /**
   * Uploads user avatar to cloudinary
   */
  static uploadAvatar = asyncHandler(async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: 'You are not authenticated' });
    }
    const userId = req.user.id;

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const avatarUrl = req.file.path;
    const user = await UserService.uploadAvatar(userId, avatarUrl);

    return res.status(200).json({
      message: 'Avatar uploaded successfully',
      data: { profileImg: user.profileImg },
    });
  });
}

export default UserController;
