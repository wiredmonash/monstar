import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { GradeStore } from '@features/grades/grade.store';
import { ReviewService } from '@features/reviews/review.service';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { UserService } from '../user.service';
import { UserProfileComponent } from './user-profile.component';

describe('UserProfileComponent', () => {
  it("deletes an account's grades only once the account is gone", () => {
    const grades = jasmine.createSpyObj<GradeStore>('GradeStore', ['forget']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: GradeStore, useValue: grades },
        { provide: ReviewService, useValue: {} },
        {
          provide: MessageService,
          useValue: jasmine.createSpyObj('MessageService', ['add']),
        },
        {
          provide: Router,
          useValue: jasmine.createSpyObj('Router', ['navigate']),
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({})) },
        },
      ],
    });
    const profile = TestBed.runInInjectionContext(
      () => new UserProfileComponent()
    );
    const users = TestBed.inject(UserService);
    spyOn(users, 'getId').and.returnValue('a');
    const request = spyOn(users, 'deleteAccount');

    request.and.returnValue(throwError(() => new Error()));
    profile.deleteAccount();
    expect(grades.forget).not.toHaveBeenCalled();

    request.and.returnValue(of({ message: '' }));
    profile.deleteAccount();
    expect(grades.forget).toHaveBeenCalledOnceWith('a');
  });
});
