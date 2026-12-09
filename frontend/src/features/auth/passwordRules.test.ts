import { describe, expect, it } from 'vitest';

import { formatCountdown, generatePassword, minutesLeft, passwordLength, passwordProblem } from './passwordRules';

describe('password length', () => {
  it('counts characters, not UTF-16 units or bytes', () => {
    expect(passwordLength('abc')).toBe(3);
    expect(passwordLength('كلمة')).toBe(4);
    expect(passwordLength('a😀b')).toBe(3);
  });

  it('accepts 10 to 128 characters only', () => {
    expect(passwordProblem('a'.repeat(9))).toBe('short');
    expect(passwordProblem('a'.repeat(10))).toBeUndefined();
    expect(passwordProblem('a'.repeat(128))).toBeUndefined();
    expect(passwordProblem('a'.repeat(129))).toBe('long');
    expect(passwordProblem('😀'.repeat(10))).toBeUndefined();
  });
});

describe('generatePassword', () => {
  it('makes 20 unambiguous characters in four hyphen-joined groups', () => {
    const password = generatePassword();
    expect(password).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{5}(-[a-km-zA-HJ-NP-Z2-9]{5}){3}$/);
    expect(passwordProblem(password)).toBeUndefined();
  });

  it('skips bytes that would favour some characters', () => {
    // 255 is above the largest multiple of the alphabet size, so it is dropped, never wrapped.
    let call = 0;
    const password = generatePassword((bytes) => {
      bytes.fill(call++ === 0 ? 255 : 0);
    });
    expect(password).toBe('aaaaa-aaaaa-aaaaa-aaaaa');
  });

  it('does not repeat', () => {
    expect(generatePassword()).not.toBe(generatePassword());
  });
});

describe('countdown', () => {
  it('writes mm:ss and rounds up', () => {
    expect(formatCountdown(900)).toBe('15:00');
    expect(formatCountdown(61)).toBe('01:01');
    expect(formatCountdown(0.2)).toBe('00:01');
    expect(formatCountdown(-3)).toBe('00:00');
  });

  it('counts whole minutes for screen readers, at least one', () => {
    expect(minutesLeft(900)).toBe(15);
    expect(minutesLeft(61)).toBe(2);
    expect(minutesLeft(5)).toBe(1);
  });
});
