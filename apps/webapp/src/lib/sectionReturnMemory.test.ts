import { describe, expect, it, beforeEach } from 'vitest';
import {
  getLastNonFeedSection,
  getLastNonSearchSection,
  recordActiveSection,
  resetSectionReturnMemory
} from './sectionReturnMemory';

describe('sectionReturnMemory', () => {
  beforeEach(() => {
    resetSectionReturnMemory();
  });

  it('defaults both return targets to home', () => {
    expect(getLastNonFeedSection()).toBe('home');
    expect(getLastNonSearchSection()).toBe('home');
  });

  it('remembers search, globe, or library when expanding Feed and returns to that exact screen', () => {
    recordActiveSection('home');
    recordActiveSection('search');
    recordActiveSection('feed');
    expect(getLastNonFeedSection()).toBe('search');
    expect(getLastNonSearchSection()).toBe('home');

    recordActiveSection('globe');
    recordActiveSection('feed');
    expect(getLastNonFeedSection()).toBe('globe');
    expect(getLastNonSearchSection()).toBe('globe');
  });
});
