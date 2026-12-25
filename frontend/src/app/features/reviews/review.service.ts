import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  ICreateReview,
  IMyReview,
  IReview,
  IReviewFullyPopulated,
  IUpdateReview,
} from './review.schema';
import { environment } from 'environments/environment';
import { map, Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class ReviewService {
  private url = `${environment.apiV2Url}/reviews`;
  private http = inject(HttpClient);

  /** Set by the review form, for the card to show itself on the page after. */
  savedId?: string;

  getMostLiked(n: number = 10): Observable<Array<IReviewFullyPopulated>> {
    const params = new HttpParams().set('n', n.toString());
    return this.http.get<Array<IReviewFullyPopulated>>(`${this.url}/popular`, {
      params,
    });
  }

  /** Your own reviews, the only ones that come with a grade. */
  getMyReviews(): Observable<Array<IMyReview>> {
    return this.http.get<Array<IMyReview>>(`${this.url}/me`, {
      withCredentials: true,
    });
  }

  getReviewsByUser(userId: string): Observable<Array<IReviewFullyPopulated>> {
    return this.http.get<Array<IReviewFullyPopulated>>(
      `${this.url}/user/${userId}`
    );
  }

  createReview(unitCode: string, review: ICreateReview): Observable<IReview> {
    return this.http.post<IReview>(
      `${this.url}/${unitCode}/create`,
      { ...this.editableFields(review), author: review.author },
      { withCredentials: true }
    );
  }

  editReview(review: IUpdateReview) {
    return this.http.put(
      `${this.url}/update/${review._id}`,
      this.editableFields(review),
      { withCredentials: true }
    );
  }

  deleteById(id: string) {
    return this.http.delete(`${this.url}/delete/${id}`, {
      withCredentials: true,
    });
  }

  toggleReaction(
    reviewId: string,
    reactionType: 'like' | 'dislike'
  ): Observable<IReview> {
    return this.http
      .patch<{
        review: IReview;
        reactions: object;
      }>(
        `${this.url}/toggle-reaction/${reviewId}`,
        { reactionType },
        { withCredentials: true }
      )
      .pipe(map((response) => response.review));
  }

  private editableFields(review: ICreateReview) {
    return {
      title: review.title,
      semester: review.semester,
      ...(review.grade === undefined ? {} : { grade: review.grade }),
      year: review.year,
      overallRating: review.overallRating,
      relevancyRating: review.relevancyRating,
      facultyRating: review.facultyRating,
      contentRating: review.contentRating,
      description: review.description,
    };
  }
}
