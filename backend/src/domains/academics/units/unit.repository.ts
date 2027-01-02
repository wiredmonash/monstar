import type { PipelineStage, UpdateQuery } from 'mongoose';

import type { IReview } from '@domains/academics/reviews';
import type { Id } from '@shared/types';

import Unit from './unit.model';
import type { IUnit, UnitQuery } from './unit.types';

/**
 * Most of a unit's size, and nothing a unit card shows. Listed by what to leave
 * out, because naming the fields to keep made the list query 2 ms slower.
 * A field added here must also leave `ListedUnit` in the frontend's unit.schema.ts.
 */
const NOT_ON_CARDS = {
  description: 0,
  requisites: 0,
  assessments: 0,
  classes: 0,
  knownPrerequisites: 0,
  leadsTo: 0,
  elective: 0,
  conditions: 0,
  aiOverview: 0,
  school: 0,
  academicOrg: 0,
  scaBand: 0,
  avgContentRating: 0,
  avgFacultyRating: 0,
  avgRelevancyRating: 0,
  'offerings._id': 0,
  'offerings.mode': 0,
  'offerings.name': 0,
  startsWithSearch: 0,
  hasRatings: 0,
  score: 0,
} as const;

const OURS = { $size: '$reviews' };
const THEIRS = '$betterHandbookRatings';
const REVIEW_COUNT = {
  $cond: [THEIRS, { $add: [OURS, { $size: THEIRS }] }, OURS],
};

const STARS_ONLY = {
  $concatArrays: [
    { $ifNull: [THEIRS, []] },
    { $ifNull: ['$quickRatings', []] },
  ],
};
const RATING_COUNT = { $add: [OURS, { $size: STARS_ONLY }] };
const RATING_SUM = {
  $add: [{ $multiply: ['$avgOverallRating', OURS] }, { $sum: STARS_ONLY }],
};
const whenRated = (numerator: object, denominator: object) => ({
  $cond: [RATING_COUNT, { $divide: [numerator, denominator] }, 0],
});
const OVERALL_RATING = whenRated(RATING_SUM, RATING_COUNT);

const TYPICAL_RATING = 3.6;
const TYPICAL_RATINGS_ADDED = 3;
const SCORE = whenRated(
  { $add: [RATING_SUM, TYPICAL_RATING * TYPICAL_RATINGS_ADDED] },
  { $add: [RATING_COUNT, TYPICAL_RATINGS_ADDED] }
);

class UnitRepository {
  static UNIT_CODE_PATTERN = /^[a-zA-Z]{3}\d{4}$/;

  /* -------------------------------- Retrieval ------------------------------- */

  /**
   * Find all units
   */
  static async findAll() {
    return await Unit.find({}).populate('reviews');
  }

  /**
   * Find unit by unitcode
   */
  static async findOneByUnitcode(
    unitcode: string,
    populateReviews = false,
    populateReviewsAuthor = false
  ) {
    const query = Unit.findOne({ unitCode: unitcode.toLowerCase() });
    return populateReviews
      ? await query.populate({
          path: 'reviews',
          populate: populateReviewsAuthor
            ? { path: 'author', select: 'username profileImg' }
            : undefined,
        })
      : await query;
  }

  /**
   * Find unit by id
   */
  static async findById(unitId: Id) {
    return await Unit.findById(unitId);
  }

  /**
   * Query for units with pagination, filtering, and sorting
   */
  static async findWithPagination(
    query: Record<string, unknown>,
    sortCriteria: Record<string, 1 | -1>,
    skip: number,
    limit: number,
    search: string
  ) {
    const countPipeline: PipelineStage[] = [
      { $match: query },
      { $count: 'total' },
    ];

    const paginatedPipeline: PipelineStage[] = [
      { $match: query },
      {
        $addFields: {
          reviewCount: REVIEW_COUNT,
          ...('score' in sortCriteria && {
            hasRatings: { $gt: [RATING_COUNT, 0] },
            score: SCORE,
          }),
          ...(search && {
            startsWithSearch: {
              $eq: [
                {
                  $indexOfCP: ['$unitCode', { $literal: search.toLowerCase() }],
                },
                0,
              ],
            },
          }),
        },
      },
      { $sort: { ...sortCriteria, _id: 1 } },
      { $skip: Number(skip) },
      { $limit: Number(limit) },
      { $project: NOT_ON_CARDS },
    ];

    const [units, countResult] = await Promise.all([
      Unit.aggregate(paginatedPipeline),
      Unit.aggregate(countPipeline),
    ]);

    const total = countResult.length > 0 ? countResult[0].total : 0;

    return { units, total };
  }

  /**
   * Query for N most reviewed units
   */
  static async findMostReviewedUnits(n: number) {
    return await Unit.aggregate([
      { $addFields: { reviewCount: REVIEW_COUNT } },
      { $sort: { reviewCount: -1 } },
      { $limit: n },
      { $project: NOT_ON_CARDS },
    ]);
  }

  static async findElectives() {
    return await Unit.aggregate([
      { $match: { elective: { $ne: null }, offerings: { $ne: null } } },
      {
        $project: {
          _id: 0,
          unitCode: 1,
          name: 1,
          level: 1,
          creditPoints: 1,
          school: 1,
          academicOrg: 1,
          elective: 1,
          conditions: 1,
          assessments: 1,
          'offerings.location': 1,
          'offerings.period': 1,
          reviewCount: REVIEW_COUNT,
          ratingCount: RATING_COUNT,
          overallRating: OVERALL_RATING,
          score: SCORE,
        },
      },
    ]);
  }

  static async findNewUnits() {
    const thisYear = { $gte: new Date().getFullYear() };
    return await Unit.find(
      { $or: [{ newIn: thisYear }, { 'tookOver.year': thisYear }] },
      '-_id unitCode name level school newIn tookOver offerings.location offerings.period'
    ).lean();
  }

  static async findWithReviewTexts(unitCodes: string[]) {
    return await Unit.find({ unitCode: { $in: unitCodes } }, 'unitCode reviews')
      .populate<{
        reviews: Pick<IReview, 'description'>[];
      }>('reviews', 'description')
      .lean();
  }

  static async countBySchool(query: UnitQuery) {
    return await Unit.aggregate<{ _id: string; units: number }>([
      { $match: query },
      { $group: { _id: '$school', units: { $sum: 1 } } },
    ]);
  }

  /**
   * Finds units that have the given unit as a prerequisite
   *
   * E.g., (given) FIT1045 -> FIT1008 (find these ones)
   */
  static async findRequiredBy(unitCode: string) {
    return await Unit.find(
      {
        'requisites.prerequisites': {
          $elemMatch: {
            units: { $in: [unitCode.toUpperCase(), unitCode.toLowerCase()] },
          },
        },
      },
      'unitCode name'
    );
  }

  /* -------------------------------- Creation -------------------------------- */

  /**
   * Create and save a new unit
   */
  static async create(unitData: Partial<IUnit>) {
    const unit = new Unit(unitData);
    return await unit.save();
  }

  /* ------------------------------ Modification ------------------------------ */

  /**
   * Update a unit by unitcode or unitId
   */
  static async updateOneByUnitcode(
    identifier: Id,
    updateData: UpdateQuery<IUnit>
  ) {
    identifier = identifier.toString();
    const isUnitCode = this.UNIT_CODE_PATTERN.test(identifier);
    const query = isUnitCode ? { unitCode: identifier } : { _id: identifier };
    return await Unit.findOneAndUpdate(query, updateData, {
      new: true,
      runValidators: true,
    });
  }

  static async saveBetterHandbookRatings(ratings: Map<string, number[]>) {
    const { modifiedCount } = await Unit.bulkWrite([
      {
        updateMany: {
          filter: {
            unitCode: { $nin: [...ratings.keys()] },
            betterHandbookRatings: { $exists: true },
          },
          update: { $unset: { betterHandbookRatings: 1 } },
        },
      },
      ...[...ratings].map(([unitCode, betterHandbookRatings]) => ({
        updateOne: {
          filter: { unitCode },
          update: { $set: { betterHandbookRatings } },
        },
      })),
    ]);
    return modifiedCount > 0;
  }
}

export default UnitRepository;
