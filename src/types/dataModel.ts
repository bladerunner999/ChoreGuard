export type UserRole = 'parent' | 'child';
export type ShieldState = 'locked' | 'unlocked' | 'pending_review' | 'error';
export type ChoreStatus = 'pending' | 'submitted' | 'approved' | 'rejected';
export type ProofStatus = 'pending' | 'approved' | 'rejected';
export type SubscriptionStatus = 'free' | 'premium' | 'trial';

export interface CallableResponse<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
}

export interface ApproveChorePayload {
  submissionId: string;
  reviewNote?: string;
}

export interface RejectChorePayload {
  submissionId: string;
  reviewNote: string;
}
