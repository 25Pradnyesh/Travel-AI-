export interface Place {
  place_id: string;
  name: string;
  formatted_address: string | null;
  latitude: number | null;
  longitude: number | null;
  rating: number | null;
  photo_url: string | null;
  maps_url: string;
}

export interface LinkToken {
  token_hash: string;
  igsid: string;
  result_id: string;
  expires_at: string;
}

export type SaveResult = 'saved' | 'duplicate' | 'unlinked' | 'missing';

export type LinkResult =
  | { status: 'linked'; igsid: string; result_id: string | null }
  | { status: 'expired' | 'conflict' };

export interface InstagramDatabase {
  /** False when this message was already claimed by an earlier delivery. */
  claimMessage(mid: string): Promise<boolean>;
  takeAnalysisSlot(igsid: string): Promise<boolean>;
  isLinked(igsid: string): Promise<boolean>;
  storeResult(igsid: string, place: Place): Promise<string>;
  getResult(igsid: string, id: string): Promise<Place | null>;
  storeToken(token: LinkToken): Promise<void>;
  saveResult(igsid: string, id: string): Promise<SaveResult>;
  redeemToken(hash: string, userId: string): Promise<LinkResult>;
  unlink(userId: string): Promise<void>;
}

export interface InstagramMessaging {
  fetch: typeof fetch;
  accessToken?: string;
}
