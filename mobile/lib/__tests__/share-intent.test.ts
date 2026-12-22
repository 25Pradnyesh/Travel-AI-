import { reelUrlFromSharedText } from '../utils';

describe('reelUrlFromSharedText', () => {
  it('accepts a plain Reel link', () => {
    expect(reelUrlFromSharedText('https://www.instagram.com/reel/C8xyzExample1/')).toBe(
      'https://www.instagram.com/reel/C8xyzExample1/'
    );
  });

  it('finds the link inside surrounding text', () => {
    expect(
      reelUrlFromSharedText('Check out this reel!\nhttps://www.instagram.com/p/AbC_123-x/ so pretty')
    ).toBe('https://www.instagram.com/p/AbC_123-x/');
  });

  it('drops query params', () => {
    expect(
      reelUrlFromSharedText('https://www.instagram.com/reel/C8xyzExample1/?igsh=MWQ1ZGUxMzBkMA==&utm_source=ig')
    ).toBe('https://www.instagram.com/reel/C8xyzExample1/');
  });

  it('returns null for text without an Instagram Reel or Post link', () => {
    expect(reelUrlFromSharedText('look at https://youtube.com/watch?v=abc')).toBeNull();
    expect(reelUrlFromSharedText('https://www.instagram.com/share/reel/abc123/')).toBeNull();
    expect(reelUrlFromSharedText('')).toBeNull();
    expect(reelUrlFromSharedText(null)).toBeNull();
  });
});
