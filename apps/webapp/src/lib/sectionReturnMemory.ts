import type { AppSection } from '../types';

export type NonFeedSection = Exclude<AppSection, 'feed'>;
export type NonSearchOrFeedSection = Exclude<AppSection, 'feed' | 'search'>;

let lastNonFeedSection: NonFeedSection = 'home';
let lastNonSearchSection: NonSearchOrFeedSection = 'home';

export const recordActiveSection = (section: AppSection): void => {
  if (section !== 'feed') {
    lastNonFeedSection = section;
  }
  if (section !== 'feed' && section !== 'search') {
    lastNonSearchSection = section;
  }
};

export const getLastNonFeedSection = (): NonFeedSection => lastNonFeedSection;

export const getLastNonSearchSection = (): NonSearchOrFeedSection => lastNonSearchSection;

export const resetSectionReturnMemory = (): void => {
  lastNonFeedSection = 'home';
  lastNonSearchSection = 'home';
};
