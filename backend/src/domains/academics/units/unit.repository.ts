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
} as const;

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
   * Find what a unit page shows. Its reviews come without their authors, and
   * like on the page, without the ones whose author is gone.
   */
  static async findForPage(unitcode: string) {
    const unit = await Unit.findOne({ unitCode: unitcode.toLowerCase() })
      .select(
        'unitCode name description avgOverallRating avgRelevancyRating avgFacultyRating avgContentRating handbookYear discontinued requisites.prerequisites aiOverview.summary aiOverview.generatedAt aiOverview.model reviews'
      )
      .populate<{ reviews: IReview[] }>({
        path: 'reviews',
        select:
          'title description year overallRating relevancyRating facultyRating contentRating likes dislikes createdAt author',
        populate: { path: 'author', select: '_id' },
      });
    if (!unit) return null;

    return {
      ...unit.toObject(),
      reviews: unit.reviews
        .filter((review) => review.author)
        .map((review) => ({ ...review.toObject(), author: undefined })),
    };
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
          reviewCount: { $size: '$reviews' },
          hasReviews: { $cond: [{ $gt: [{ $size: '$reviews' }, 0] }, 1, 0] },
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
      { $addFields: { reviewCount: { $size: '$reviews' } } },
      { $sort: { reviewCount: -1 } },
      { $limit: n },
      { $project: NOT_ON_CARDS },
    ]);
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
}

export default UnitRepository;
