import { createHash } from 'node:crypto';

import { v2 as cloudinary } from 'cloudinary';
import mongoose from 'mongoose';

import { Review } from '@domains/academics/reviews';
import { Unit } from '@domains/academics/units';
import { Grades } from '@domains/grades';
import { Notification } from '@domains/identity/notifications';
import {
  TokenProvider,
  User,
  UserRepository,
  UserService,
} from '@domains/identity/users';
import {
  Error403Forbidden,
  Error404NotFound,
  Error409Conflict,
} from '@shared/errors/errors';

const { mockVerifyIdToken } = vi.hoisted(() => ({
  mockVerifyIdToken: vi.fn(),
}));

vi.mock('google-auth-library', () => {
  return {
    OAuth2Client: vi.fn().mockImplementation(function () {
      return {
        verifyIdToken: mockVerifyIdToken,
      };
    }),
  };
});

describe(UserService.name, () => {
  afterEach(() => vi.clearAllMocks());

  // Authentication

  describe(UserService.googleAuthenticate.name, () => {
    const fakeIdTokenString = 'fake-token-string';

    /**
     * Helper: mocks google response for a specific email
     */
    const setupGoogleMock = (
      email: string,
      name = 'Test User',
      sub = '123456789',
      nonce?: string
    ) => {
      mockVerifyIdToken.mockResolvedValue({
        getPayload: () => ({
          email,
          name,
          sub,
          nonce,
          picture: 'http://example.com/pic.jpg',
        }),
      });
    };

    it('should create a new user for a valid monash email', async () => {
      // arrange
      const email = 'jdoe1234@student.monash.edu';
      setupGoogleMock(email);

      // act
      const result = await UserService.googleAuthenticate(fakeIdTokenString);

      // assert
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result.user.email).toBe(email);
      expect(result.user.username).toBe('jdoe1234');

      const dbUser = (await User.findOne({ email }))!;
      expect(dbUser).toBeTruthy();
      expect(dbUser.isGoogleUser).toBe(true);
    });

    it('should create a new user for a valid monash staff/masters email', async () => {
      // arrange
      const email = 'john.doe@monash.edu';
      setupGoogleMock(email);

      // act
      const result = await UserService.googleAuthenticate(fakeIdTokenString);

      // assert
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result.user.email).toBe(email);
      expect(result.user.username).toBe('john');

      const dbUser = (await User.findOne({ email }))!;
      expect(dbUser).toBeTruthy();
      expect(dbUser.isGoogleUser).toBe(true);
    });

    it('should throw Error403Forbidden for non-Monash emails', async () => {
      // arrange
      setupGoogleMock('nonmonashuser@gmail.com');

      // act and assert
      await expect(
        UserService.googleAuthenticate(fakeIdTokenString)
      ).rejects.toThrow(Error403Forbidden);
    });

    it('takes a sign-in only from the browser that asked Google for it', async () => {
      const email = 'nonc1234@student.monash.edu';
      const secret = 'only-this-browser-has-it';
      const fingerprint = createHash('sha256').update(secret);
      const nonce = `key.${fingerprint.digest('base64url')}`;
      setupGoogleMock(email, 'Test User', 'google-nonce', nonce);

      for (const wrong of [undefined, '', 'another-secret'])
        await expect(
          UserService.googleAuthenticate(fakeIdTokenString, wrong)
        ).rejects.toThrow(Error403Forbidden);
      expect(await User.countDocuments({ email })).toBe(0);

      await UserService.googleAuthenticate(fakeIdTokenString, secret);
      expect(await User.countDocuments({ email })).toBe(1);
    });

    it('should login an existing Google user and keep their other sessions', async () => {
      // arrange
      const email = 'jdoe6969@student.monash.edu';
      const googleID = 'google-123';
      const existingUser = await User.create({
        email,
        username: 'jdoe6969',
        googleID,
        isGoogleUser: true,
        verified: true,
        refreshToken: 'from-before-sessions',
        sessions: [
          { sessionId: 'l', tokenHash: 'laptop', expires: new Date() },
        ],
      });
      setupGoogleMock(email, 'Existing User', googleID);

      // act
      const result = await UserService.googleAuthenticate(fakeIdTokenString);
      const updatedUser = (await User.findById(existingUser._id).select(
        '+sessions +refreshToken'
      ))!;

      // assert
      expect(result.user._id.toString()).toEqual(existingUser._id.toString());
      expect(updatedUser.refreshToken).toBeUndefined();
      expect(updatedUser.sessions?.map((s) => s.tokenHash)).toEqual([
        'laptop',
        TokenProvider.hashRefreshToken(result.refreshToken.split('.')[2]),
      ]);
    });

    it('should match an existing Google user by Google ID when the email differs', async () => {
      // arrange: user's stored email differs from the email Google returns,
      // but the Google sub (googleID) is the same
      const storedEmail = 'jdoe4242@student.monash.edu';
      const newEmail = 'jane.doe@monash.edu';
      const googleID = 'google-shared-sub';
      const existingUser = await User.create({
        email: storedEmail,
        username: 'jdoe4242',
        googleID,
        isGoogleUser: true,
        verified: true,
      });
      setupGoogleMock(newEmail, 'Jane Doe', googleID);

      // act
      const result = await UserService.googleAuthenticate(fakeIdTokenString);

      // assert: matched the existing user rather than creating a new one
      expect(result.user._id.toString()).toEqual(existingUser._id.toString());
      expect(await User.countDocuments({ googleID })).toBe(1);
    });

    it('should throw Error409Conflict if account exists but is not a Google account', async () => {
      const email = 'jdoe6767@student.monash.edu';
      await User.create({
        email,
        username: 'jdoe6767',
        isGoogleUser: false,
        verified: true,
      });

      setupGoogleMock(email);

      await expect(
        UserService.googleAuthenticate(fakeIdTokenString)
      ).rejects.toThrow(Error409Conflict);
    });
  });

  // Account deletion

  describe(UserService.deleteUser.name, () => {
    it('lets a user delete their own account', async () => {
      const user = await User.create({
        email: 'selfdel@student.monash.edu',
        username: 'selfdel',
        verified: true,
      });

      await UserService.deleteUser(user._id.toString(), user._id.toString());

      expect((await User.findById(user._id))?.deletedAt).toBeInstanceOf(Date);
    });

    it('lets an admin delete another user', async () => {
      const admin = await User.create({
        email: 'admin@monash.edu',
        username: 'admin',
        admin: true,
        verified: true,
      });
      const target = await User.create({
        email: 'target@student.monash.edu',
        username: 'target',
        verified: true,
      });

      await UserService.deleteUser(admin._id.toString(), target._id.toString());

      expect((await User.findById(target._id))?.deletedAt).toBeInstanceOf(Date);
    });

    /**
     * Helper: seeds an author with a review in each of two units, a like and
     * a dislike on another user's reviews in those units, and a notification
     */
    const seedAuthorWithActivity = async () => {
      const [author, other] = await User.create([
        { email: 'auth1234@student.monash.edu', username: 'auth1234' },
        { email: 'othr1234@student.monash.edu', username: 'othr1234' },
      ]);
      const [unitA, unitB] = await Unit.create(
        ['tst1001', 'tst1002'].map((unitCode) => ({
          unitCode,
          name: 'Test unit',
          level: 1,
          creditPoints: 6,
          school: 'Test school',
          academicOrg: 'Test org',
          scaBand: '1',
        }))
      );

      const review = (
        unit: typeof unitA,
        by: typeof author,
        rating: number
      ) => ({
        title: 'Test review',
        semester: 'First semester',
        year: 2025,
        overallRating: rating,
        relevancyRating: rating,
        facultyRating: rating,
        contentRating: rating,
        description: 'Test review text',
        unit: unit._id,
        author: by._id,
      });
      const [ownA, ownB, likedA, dislikedB] = await Review.create([
        review(unitA, author, 1),
        review(unitB, author, 1),
        { ...review(unitA, other, 4), likes: 1 },
        { ...review(unitB, other, 3), dislikes: 1 },
      ]);

      await Unit.updateOne(
        { _id: unitA._id },
        { reviews: [ownA._id, likedA._id] }
      );
      await Unit.updateOne(
        { _id: unitB._id },
        { reviews: [ownB._id, dislikedB._id] }
      );
      await User.updateOne(
        { _id: author._id },
        { likedReviews: [likedA._id], dislikedReviews: [dislikedB._id] }
      );
      await Notification.create({
        data: { message: 'othr1234 liked your review on TST1001' },
        navigateTo: '/unit/tst1001',
        review: ownA._id,
        user: author._id,
      });
      await Grades.create({
        _id: author._id,
        version: 3,
        data: 'aXY.bXkgbWFya3M',
      });

      return { author, unitA, unitB, likedA, dislikedB };
    };

    const savedMarks = ({ _id }: { _id: mongoose.Types.ObjectId }) =>
      Grades.findById(_id).lean();

    const storedReviews = ({ _id }: { _id: mongoose.Types.ObjectId }) =>
      Review.collection.find({ author: _id }).sort({ _id: 1 }).toArray();

    const deletedReviews = () =>
      mongoose.connection.collection('deletedreviews');

    const averages = (rating: number) => ({
      avgOverallRating: rating,
      avgRelevancyRating: rating,
      avgFacultyRating: rating,
      avgContentRating: rating,
    });

    const deleteAndExpire = async (author: {
      _id: mongoose.Types.ObjectId;
    }) => {
      await UserService.deleteUser(
        author._id.toString(),
        author._id.toString()
      );
      await User.updateOne(
        { _id: author._id },
        { deletedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) }
      );
    };

    it('hides the reviews and recalculates unit averages, keeping votes and marks until the purge', async () => {
      const { author, unitA, unitB, likedA, dislikedB } =
        await seedAuthorWithActivity();
      const marks = await savedMarks(author);

      await UserService.deleteUser(
        author._id.toString(),
        author._id.toString()
      );

      expect((await User.findById(author._id))?.deletedAt).toBeInstanceOf(Date);
      expect(await Review.find({ author: author._id })).toHaveLength(0);
      expect(
        await deletedReviews().countDocuments({ author: author._id })
      ).toBe(2);

      const unitAAfter = (await Unit.findById(unitA._id))!;
      const unitBAfter = (await Unit.findById(unitB._id))!;
      expect(unitAAfter.reviews.map(String)).toEqual([likedA._id.toString()]);
      expect(unitAAfter.toObject()).toMatchObject(averages(4));
      expect(unitBAfter.reviews.map(String)).toEqual([
        dislikedB._id.toString(),
      ]);
      expect(unitBAfter.toObject()).toMatchObject(averages(3));

      expect((await Review.findById(likedA._id))?.likes).toBe(1);
      expect(await Notification.find({ user: author._id })).toHaveLength(1);
      expect(await savedMarks(author)).toEqual(marks);
    });

    it('restores the account with its reviews and marks when the user signs back in', async () => {
      const { author, unitA } = await seedAuthorWithActivity();
      const marks = await savedMarks(author);
      const reviews = await storedReviews(author);
      await User.updateOne({ _id: author._id }, { isGoogleUser: true });
      await UserService.deleteUser(
        author._id.toString(),
        author._id.toString()
      );

      await Unit.updateMany({}, { $pull: { tags: 'most-reviews' } });
      mockVerifyIdToken.mockResolvedValue({
        getPayload: () => ({ email: author.email, sub: 'restore-sub' }),
      });
      const { user } = await UserService.googleAuthenticate('token');

      expect(user._id.toString()).toBe(author._id.toString());
      expect((await User.findById(author._id))?.deletedAt).toBeNull();
      expect(await storedReviews(author)).toEqual(reviews);
      expect(
        await deletedReviews().countDocuments({ author: author._id })
      ).toBe(0);
      const unitAAfter = await Unit.findById(unitA._id);
      expect(unitAAfter?.reviews).toHaveLength(2);
      expect(unitAAfter?.toObject()).toMatchObject(averages(2.5));
      expect(await Unit.countDocuments({ tags: 'most-reviews' })).toBe(1);
      expect(await savedMarks(author)).toEqual(marks);
    });

    it('hides a deleted account from lookups and keeps its username reserved', async () => {
      const [gone, other] = await User.create([
        { email: 'gone1234@student.monash.edu', username: 'gone' },
        { email: 'othr5678@student.monash.edu', username: 'other' },
      ]);
      await UserService.deleteUser(gone._id.toString(), gone._id.toString());

      await expect(UserService.getByUsername('gone')).rejects.toThrow(
        Error404NotFound
      );
      expect(
        (await UserService.getAllUsers()).map((u) => u.username)
      ).not.toContain('gone');
      await expect(
        UserService.updateUser(
          other._id.toString(),
          other._id.toString(),
          'gone'
        )
      ).rejects.toThrow(Error409Conflict);
    });

    it('purges accounts past the grace period with the full cascade', async () => {
      const { author, likedA, dislikedB } = await seedAuthorWithActivity();
      await deleteAndExpire(author);

      expect(await UserService.purgeDeletedUsers()).toEqual({
        purged: 1,
        failed: 0,
      });

      expect(await User.findById(author._id)).toBeNull();
      expect(
        await deletedReviews().countDocuments({ author: author._id })
      ).toBe(0);
      expect(await Notification.find({ user: author._id })).toHaveLength(0);
      expect((await Review.findById(likedA._id))!.likes).toBe(0);
      expect((await Review.findById(dislikedB._id))!.dislikes).toBe(0);
      expect(await savedMarks(author)).toBeNull();
    });

    it('takes the votes back and deletes the picture once when two purges overlap', async () => {
      const { author, likedA, dislikedB } = await seedAuthorWithActivity();
      await User.updateOne(
        { _id: author._id },
        { profileImg: 'https://res.cloudinary.com/demo/user_avatars/old.png' }
      );
      await deleteAndExpire(author);
      const destroy = vi
        .spyOn(cloudinary.uploader, 'destroy')
        .mockResolvedValue({ result: 'ok' });

      await Promise.all([
        UserService.purgeDeletedUsers(),
        UserService.purgeDeletedUsers(),
      ]);

      expect((await Review.findById(likedA._id))?.likes).toBe(0);
      expect((await Review.findById(dislikedB._id))?.dislikes).toBe(0);
      expect(destroy).toHaveBeenCalledExactlyOnceWith('user_avatars/old');
    });

    it('spares an account that was restored while the purge was running', async () => {
      const { author } = await seedAuthorWithActivity();
      const marks = await savedMarks(author);
      await deleteAndExpire(author);
      const startSession = mongoose.startSession.bind(mongoose);
      vi.spyOn(mongoose, 'startSession').mockImplementationOnce(async () => {
        await UserRepository.restoreById(author._id);
        return startSession();
      });

      await UserService.purgeDeletedUsers();

      expect(await User.findById(author._id)).not.toBeNull();
      expect(await Review.find({ author: author._id })).toHaveLength(2);
      expect(await savedMarks(author)).toEqual(marks);
    });

    it('leaves accounts inside the grace period alone', async () => {
      const { author } = await seedAuthorWithActivity();
      await UserService.deleteUser(
        author._id.toString(),
        author._id.toString()
      );

      expect(await UserService.purgeDeletedUsers()).toEqual({
        purged: 0,
        failed: 0,
      });
      expect(await User.findById(author._id)).not.toBeNull();
    });

    it('keeps the account and its archived reviews when the purge fails', async () => {
      const { author } = await seedAuthorWithActivity();
      await deleteAndExpire(author);
      vi.spyOn(Notification, 'deleteMany').mockReturnValueOnce({
        session: () => Promise.reject(new Error('simulated write failure')),
      } as never);

      expect(await UserService.purgeDeletedUsers()).toEqual({
        purged: 0,
        failed: 1,
      });

      expect(await User.findById(author._id)).not.toBeNull();
      expect(
        await deletedReviews().countDocuments({ author: author._id })
      ).toBe(2);
    });

    it('throws Error403Forbidden when a non-admin deletes another user', async () => {
      const caller = await User.create({
        email: 'caller@student.monash.edu',
        username: 'caller',
        verified: true,
      });
      const target = await User.create({
        email: 'other@student.monash.edu',
        username: 'other',
        verified: true,
      });

      await expect(
        UserService.deleteUser(caller._id.toString(), target._id.toString())
      ).rejects.toThrow(Error403Forbidden);

      expect(await User.findById(target._id)).not.toBeNull();
    });

    it('throws Error404NotFound when the requesting user does not exist', async () => {
      const target = await User.create({
        email: 'stillhere@student.monash.edu',
        username: 'stillhere',
        verified: true,
      });
      const ghostId = new mongoose.Types.ObjectId().toString();

      await expect(
        UserService.deleteUser(ghostId, target._id.toString())
      ).rejects.toThrow(Error404NotFound);
    });

    it('throws Error404NotFound when the target user does not exist', async () => {
      const caller = await User.create({
        email: 'requester@student.monash.edu',
        username: 'requester',
        verified: true,
      });
      const missingId = new mongoose.Types.ObjectId().toString();

      await expect(
        UserService.deleteUser(caller._id.toString(), missingId)
      ).rejects.toThrow(Error404NotFound);
    });
  });
});
