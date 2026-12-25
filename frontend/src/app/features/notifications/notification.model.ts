export interface Notification {
  _id: string;
  data: ReviewData;
  navigateTo: string;
  isRead: boolean;
  timestamp?: string;
}

export interface ReviewData {
  message: string;
  user: {
    profileImg: string;
    username: string;
  };
}
