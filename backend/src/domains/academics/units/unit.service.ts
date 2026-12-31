import type { UpdateQuery } from 'mongoose';

import CacheProvider from '@infrastructure/cache/cache';
import { Error404NotFound, Error422Unprocessable } from '@shared/errors/errors';

import { countGrades } from './gradeCounts';
import { getSortCriteria } from './unit.sortOptions';
import { buildFilterQuery } from './unit.filterHelpers';
import UnitRepository from './unit.repository';
import type { IUnit, UnitFilters } from './unit.types';

class UnitService {
  /**
   * Get all units
   */
  static fetchAll = async () => {
    return await UnitRepository.findAll();
  };

  /**
   * Get units filtered
   */
  static fetchPaginated = async (
    filterOptions: UnitFilters & {
      offset?: number;
      limit?: number;
      sort?: string;
    }
  ) => {
    const { offset = 0, limit = 10, sort = 'Alphabetic' } = filterOptions;

    const query = buildFilterQuery(filterOptions);
    const sortCriteria = getSortCriteria(sort);

    return await UnitRepository.findWithPagination(
      query,
      sortCriteria,
      offset,
      limit,
      String(filterOptions.search ?? '')
    );
  };

  /**
   * Get N most reviewed units
   */
  static fetchMostReviewed = async (n = 10) => {
    return await CacheProvider.getOrSet(
      'units:popular-cards',
      async () => {
        return await UnitRepository.findMostReviewedUnits(n);
      },
      CacheProvider.POPULAR_UNITS_TTL
    );
  };

  static fetchReviewedPerFaculty = async () => {
    const schools = await UnitRepository.countBySchool(
      buildFilterQuery({ showReviewed: 'true' })
    );
    return Object.fromEntries(
      schools.map(({ _id, units }) => [_id.replace('Faculty of ', ''), units])
    );
  };

  /**
   * Get a unit by unitcode
   */
  static fetchByCode = async (
    unitCode: string,
    populateReviews = false,
    populateReviewsAuthor = false
  ) => {
    const unit = await UnitRepository.findOneByUnitcode(
      unitCode,
      populateReviews,
      populateReviewsAuthor
    );
    if (!unit) throw new Error404NotFound('Unit not found');
    if (!populateReviews) return unit;

    const { reviews, ...fields } = unit.toObject<
      Omit<IUnit, 'reviews'> & { reviews: { grade?: string | null }[] }
    >();
    return {
      ...fields,
      reviews: reviews.map((review) => ({ ...review, grade: undefined })),
      gradeCounts: countGrades(reviews.map((review) => review.grade)),
    };
  };

  /**
   * Modify a unit
   */
  static modifyByUnitcode = async (
    unitCode: string,
    updateData: UpdateQuery<IUnit>
  ) => {
    const allowedFields = [
      'name',
      'description',
      'avgOverallRating',
      'avgContentRating',
      'avgFacultyRating',
      'avgRelevancyRating',
    ];
    const hasOnlyAllowedFields = Object.keys(updateData).every((key) =>
      allowedFields.includes(key)
    );
    if (!hasOnlyAllowedFields)
      throw new Error422Unprocessable(
        'Disallowed fields present in update data'
      );
    const unit = await UnitRepository.updateOneByUnitcode(unitCode, updateData);
    if (!unit) throw new Error404NotFound('Unit not found');
    return unit;
  };

  /**
   * Fetch all units that have the given unit as a prerequisite
   */
  static fetchUnitsRequiredBy = async (unitCode: string) => {
    const unit = await UnitRepository.findOneByUnitcode(unitCode);
    if (!unit) throw new Error404NotFound('Unit not found');
    return await UnitRepository.findRequiredBy(unitCode);
  };
}

export default UnitService;
