import { BASE_URL } from '@shared/constants';
import { countText, overallRatingOf } from '../overall-rating.helper';
import { IUnitDeeplyPopulated } from '../unit.schema';

// Title
const getMetaUnitOverviewTitle = (unitCode: string, unitName: string): string =>
  `${unitCode} (${unitName}) Student Reviews at Monash University`;

// Description
const getMetaUnitOverviewDescription = (
  reviewCount: number,
  unitCode: string,
  unitName: string
): string =>
  `Read ${reviewCount} student reviews for ${unitCode} (${unitName}) at Monash University. See ratings, difficulty level, and student experiences.`;

// Keywords
const getMetaUnitOverviewKeywords = (
  unitCode: string,
  unitName: string
): string =>
  `${unitCode}, ${unitName}, Monash, Monash Uni, Monash University, unit reviews, student reviews, MonSTAR, ${unitCode} reviews, ${unitCode} difficulty, ${unitCode} ratings, ${unitCode} monstar`;

// Open Graph Title
const getMetaUnitOverviewOpenGraphTitle = (
  unitCode: string,
  unitName: string
): string => `${unitCode} - ${unitName} | Student Reviews`;

// Open Graph Description
const getMetaUnitOverviewOpenGraphDescription = (
  unitCode: string,
  averageRating: number,
  counts: string
): string =>
  `See what students think about ${unitCode}. Average rating: ${averageRating}/5 from ${counts}.`;

// Twitter Title
const getMetaUnitOverviewTwitterTitle = (unitCode: string): string =>
  `${unitCode} Student Reviews at Monash University`;

// Twitter Description
const getMetaUnitOverviewTwitterDescription = (
  unitCode: string,
  unitName: string,
  averageRating: number
): string =>
  `See what Monash students think about ${unitCode} (${unitName}). Average rating: ${averageRating}/5.`;

export function getUnitPageMeta(unit: IUnitDeeplyPopulated) {
  const { count, reviewCount, average } = overallRatingOf(unit);
  const averageRating = +average.toFixed(1);
  const unitCode = unit.unitCode.toUpperCase();
  const unitName = unit.name;
  const url = `${BASE_URL}/unit/${unit.unitCode}`;

  const tags: Record<string, string> = {
    description: getMetaUnitOverviewDescription(
      reviewCount,
      unitCode,
      unitName
    ),
    keywords: getMetaUnitOverviewKeywords(unitCode, unitName),
    'og:title': getMetaUnitOverviewOpenGraphTitle(unitCode, unitName),
    'og:description': getMetaUnitOverviewOpenGraphDescription(
      unitCode,
      averageRating,
      countText(count, reviewCount)
    ),
    'og:url': url,
    'og:type': 'website',
    'twitter:card': 'summary',
    'twitter:title': getMetaUnitOverviewTwitterTitle(unitCode),
    'twitter:description': getMetaUnitOverviewTwitterDescription(
      unitCode,
      unitName,
      averageRating
    ),
    ...(count === 0 && {
      'og:description': 'No reviews yet.',
      'twitter:description': 'No reviews yet.',
    }),
  };

  return { title: getMetaUnitOverviewTitle(unitCode, unitName), tags, url };
}
