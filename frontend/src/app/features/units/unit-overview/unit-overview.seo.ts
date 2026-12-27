// Title
export const getMetaUnitOverviewTitle = (
  unitCode: string,
  unitName: string
): string => `${unitCode} (${unitName}) Student Reviews at Monash University`;

// Description
export const getMetaUnitOverviewDescription = (
  reviewCount: number,
  unitCode: string,
  unitName: string
): string =>
  `Read ${reviewCount} student reviews for ${unitCode} (${unitName}) at Monash University. See ratings, difficulty level, and student experiences.`;

// Keywords
export const getMetaUnitOverviewKeywords = (
  unitCode: string,
  unitName: string
): string =>
  `${unitCode}, ${unitName}, Monash, Monash Uni, Monash University, unit reviews, student reviews, MonSTAR, ${unitCode} reviews, ${unitCode} difficulty, ${unitCode} ratings, ${unitCode} monstar`;

// Open Graph Title
export const getMetaUnitOverviewOpenGraphTitle = (
  unitCode: string,
  unitName: string
): string => `${unitCode} - ${unitName} | Student Reviews`;

// Open Graph Description
export const getMetaUnitOverviewOpenGraphDescription = (
  unitCode: string,
  averageRating: number,
  reviewCount: number
): string =>
  `See what students think about ${unitCode}. Average rating: ${averageRating}/5 from ${reviewCount} reviews.`;

// Twitter Title
export const getMetaUnitOverviewTwitterTitle = (unitCode: string): string =>
  `${unitCode} Student Reviews at Monash University`;

// Twitter Description
export const getMetaUnitOverviewTwitterDescription = (
  unitCode: string,
  unitName: string,
  averageRating: number
): string =>
  `See what Monash students think about ${unitCode} (${unitName}). Average rating: ${averageRating}/5.`;
