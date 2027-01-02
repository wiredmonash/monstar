import express from 'express';

import ReviewController from './review.controller';
import { adminMiddleware, userMiddleware } from '@domains/identity/users';

const router = express.Router();

router.get(
  '/',
  adminMiddleware,
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Get all reviews with optional filter'
  ReviewController.getAll
);

router.get(
  '/popular',
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Get N most liked reviews'
  ReviewController.getMostLiked
);

router.get(
  '/:unit',
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Get all reviews for a specific unit'
  ReviewController.getByUnit
);

router.get(
  '/user/:userId',
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Get all reviews by a specific user'
  ReviewController.getByUser
);

router.post(
  '/:unit/create',
  userMiddleware,
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Create a review for a specific unit'
  ReviewController.createReview
);

router.put(
  '/:unit/quick-rating',
  userMiddleware,
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Save your stars for a unit, or remove them with 0'
  ReviewController.saveQuickRating
);

router.put(
  '/update/:reviewId',
  userMiddleware,
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Update a review by ID'
  ReviewController.updateReview
);

router.delete(
  '/delete/:reviewId',
  userMiddleware,
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Delete a review by ID'
  ReviewController.deleteReview
);

router.patch(
  '/toggle-reaction/:reviewId',
  userMiddleware,
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Toggle like/dislike on a review'
  ReviewController.toggleReaction
);

export default router;
