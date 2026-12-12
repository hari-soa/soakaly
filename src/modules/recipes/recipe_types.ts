import type { UserSummaryResponse } from '../users/user_summary.js';

export type Visibility = 'private' | 'public';

export interface Ingredient {
  name: string;
  quantity: string | null;
}

export interface RecipeContent {
  title: string;
  category: string;
  servings: number | null;
  prepTimeMinutes: number | null;
  ingredients: Ingredient[];
  steps: string[];
  sourceUrl: string | null;
  notes: string | null;
}

export interface RecipeInput extends RecipeContent {
  visibility: Visibility;
}

export interface RecipeRecord extends RecipeContent {
  id: string;
  imagePath: string | null;
  shareToken: string | null;
  visibility: Visibility;
  createdAt: Date;
  updatedAt: Date;
  ownerId: string;
  ownerUsername: string;
  ownerProfileName: string;
  ownerAvatarPath: string | null;
}

export interface RecipeSummaryResponse {
  id: string;
  title: string;
  imageUrl: string | null;
  category: string;
  servings: number | null;
  prepTimeMinutes: number | null;
  visibility: Visibility;
  owner: UserSummaryResponse;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeResponse extends RecipeSummaryResponse {
  ingredients: Ingredient[];
  steps: string[];
  sourceUrl: string | null;
  notes: string | null;
  isOwner: boolean;
  shareUrl: string | null;
}
