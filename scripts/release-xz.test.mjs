import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { compress, sectionOffsets } from './release-xz.mjs';

const sections = `
  [ 8] .rodata       PROGBITS 0000000000100000 000100 00080c 00 A  0 0 8
  [10] .eh_frame_hdr PROGBITS 0000000000200000 001000 000100 00 A  0 0 4
  [11] .eh_frame     PROGBITS 0000000000200100 001100 000800 00 A  0 0 8
  [13] .text         PROGBITS 0000000000300000 002000 002000 00 AX 0 0 4`;

test('use file offsets from this build, independently of virtual addresses', () => {
  assert.deepEqual(sectionOffsets(sections, 16384), [256, 4096, 4352, 8192]);
  assert.deepEqual(sectionOffsets(sections.replace('002000 002000', '003000 002000'), 16384),
    [256, 4096, 4352, 12288]);
});

test('unavailable, reordered or out-of-bounds sections use plain XZ', () => {
  assert.deepEqual(sectionOffsets('', 16384), []);
  assert.deepEqual(sectionOffsets(sections.replace('.eh_frame_hdr', '.other'), 16384), []);
  assert.deepEqual(sectionOffsets(sections.replace('001100', '000f00'), 16384), []);
  assert.deepEqual(sectionOffsets(sections, 8192), []);
});

test('both encodings preserve the whole tar, including files before and after the binary', () => {
  const binary = Buffer.alloc(16384, 7);
  const offsets = sectionOffsets(sections, binary.length);
  for (const prefix of [512, 5632]) {
    const tar = Buffer.concat([Buffer.alloc(prefix, 3), binary, Buffer.alloc(2048, 1)]);
    for (const cuts of [[], offsets]) {
      const input = compress(tar, binary, cuts);
      assert.deepEqual(execFileSync('xz', ['-dc'], { input }), tar);
    }
  }
});

test('reject a mismatched executable', () => {
  assert.throws(() => compress(Buffer.from('tar'), Buffer.from('other'), []), /executable/);
});
