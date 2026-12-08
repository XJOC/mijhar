import { describe, expect, it } from 'vitest';

import { applyFormat } from './formatActions';

describe('applyFormat', () => {
  it('wraps the selection in bold or italic and keeps it selected', () => {
    expect(applyFormat('a كلمة b', 2, 6, 'bold')).toEqual({ value: 'a **كلمة** b', start: 4, end: 8 });
    expect(applyFormat('a كلمة b', 2, 6, 'italic')).toEqual({ value: 'a *كلمة* b', start: 3, end: 7 });
  });

  it('writes a placeholder to type over when nothing is selected', () => {
    const result = applyFormat('', 0, 0, 'bold');
    expect(result.value.startsWith('**')).toBe(true);
    expect(result.value.endsWith('**')).toBe(true);
    expect(result.value.slice(result.start, result.end)).not.toBe('');
  });

  it('makes a link of the selection and selects the target to replace', () => {
    const result = applyFormat('انظر دليل هنا', 5, 9, 'link');
    expect(result.value).toBe('انظر [دليل](https://) هنا');
    expect(result.value.slice(result.start, result.end)).toBe('https://');
  });

  it('prefixes each selected line with a bullet, and takes it off a line that has one', () => {
    expect(applyFormat('أ\nب', 0, 3, 'bullets').value).toBe('- أ\n- ب');
    expect(applyFormat('- أ\n- ب', 0, 7, 'bullets').value).toBe('أ\nب');
  });

  it('numbers the selected lines from 1', () => {
    expect(applyFormat('أ\nب\nج', 0, 5, 'numbers').value).toBe('1. أ\n2. ب\n3. ج');
  });

  it('turns a bullet line into a numbered one instead of stacking marks', () => {
    expect(applyFormat('- أ\n- ب', 0, 7, 'numbers').value).toBe('1. أ\n2. ب');
  });

  it('makes the line a heading inside the text, and takes the heading off', () => {
    expect(applyFormat('عنوان\nنص', 2, 2, 'heading').value).toBe('### عنوان\nنص');
    expect(applyFormat('### عنوان\nنص', 4, 4, 'heading').value).toBe('عنوان\nنص');
  });

  it('touches only the lines the selection reaches', () => {
    expect(applyFormat('أ\nب\nج', 2, 3, 'bullets').value).toBe('أ\n- ب\nج');
  });
});
