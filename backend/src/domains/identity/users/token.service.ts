import crypto from 'node:crypto';

import jwt, { SignOptions } from 'jsonwebtoken';
import type { Types } from 'mongoose';

import type { Id } from '@shared/types';

class TokenProvider {
  static REFRESH_TOKEN_BYTE_LENGTH = 40;

  static ACCESS_TOKEN_EXPIRY = 15 * 60 * 1000; // 15 minutes
  static REFRESH_TOKEN_EXPIRY = 180 * 24 * 60 * 60 * 1000; // 180 days
  static REFRESH_TOKEN_OVERLAP = 60 * 1000; // 1 minute

  static generateAccessToken(
    userId: string | Types.ObjectId,
    isAdmin: boolean
  ) {
    const options: SignOptions = {
      expiresIn:
        this.ACCESS_TOKEN_EXPIRY.toString() as SignOptions['expiresIn'],
    };
    return jwt.sign(
      { id: userId, isAdmin },
      process.env.JWT_SECRET as string,
      options
    );
  }

  /**
   * A refresh token is `userId.sessionId.secret`. The first two stay the same
   * for the whole session. Only a hash of the secret is stored.
   */
  static generateRefreshToken(userId: Id) {
    const sessionId = crypto.randomBytes(16).toString('hex');
    const secret = crypto
      .randomBytes(this.REFRESH_TOKEN_BYTE_LENGTH)
      .toString('hex');
    return {
      sessionId,
      secret,
      token: this.formatRefreshToken(userId, sessionId, secret),
    };
  }

  static formatRefreshToken(userId: Id, sessionId: string, secret: string) {
    return `${userId}.${sessionId}.${secret}`;
  }

  /**
   * Split a refresh token. One from before sessions existed is only a secret:
   * it has no user, and gets a session id that is always the same.
   */
  static parseRefreshToken(token: string) {
    const parts = /^([0-9a-f]{24})\.([0-9a-f]{32})\.([0-9a-f]+)$/.exec(token);
    if (parts)
      return { userId: parts[1], sessionId: parts[2], secret: parts[3] };
    return {
      userId: undefined,
      sessionId: this.derive('session-id', token).slice(0, 32),
      secret: token,
    };
  }

  /**
   * The secret that replaces the given one. The same input gives the same
   * output, so requests that overlap a refresh all get the same new cookie.
   */
  static nextSecret(secret: string) {
    return this.derive('next-refresh-token', secret);
  }

  private static derive(purpose: string, secret: string) {
    const { JWT_SECRET } = process.env;
    if (!JWT_SECRET) throw new Error('JWT_SECRET is not set');
    return crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`${purpose}:${secret}`)
      .digest('hex');
  }

  static hashRefreshToken(token: string) {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
}

export default TokenProvider;
