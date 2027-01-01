import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCastTime,
  isCastableStreamUrl,
  resolveCastContentType,
} from './castService';

test('isCastableStreamUrl accepts http/https streams and rejects local/magnet URLs', () => {
  assert.equal(isCastableStreamUrl('https://cdn.example.com/ep1.m3u8'), true);
  assert.equal(isCastableStreamUrl('http://192.168.1.5:8080/video.mp4'), true);
  assert.equal(isCastableStreamUrl(''), false);
  assert.equal(isCastableStreamUrl(undefined), false);
  assert.equal(isCastableStreamUrl('blob:https://animix.app/1234'), false);
  assert.equal(isCastableStreamUrl('file:///storage/emulated/0/ep1.mp4'), false);
  assert.equal(isCastableStreamUrl('http://localhost/_capacitor_file_/ep1.mp4'), false);
  assert.equal(isCastableStreamUrl('magnet:?xt=urn:btih:abcdef'), false);
});

test('resolveCastContentType maps HLS, DASH, WebM, MKV, and MP4 accurately', () => {
  assert.equal(resolveCastContentType('https://cdn.example.com/master.m3u8?token=1'), 'application/x-mpegurl');
  assert.equal(resolveCastContentType('https://cdn.example.com/hls/stream'), 'application/x-mpegurl');
  assert.equal(resolveCastContentType('https://cdn.example.com/manifest.mpd'), 'application/dash+xml');
  assert.equal(resolveCastContentType('https://cdn.example.com/ep1.webm'), 'video/webm');
  assert.equal(resolveCastContentType('https://cdn.example.com/ep1.mkv'), 'video/x-matroska');
  assert.equal(resolveCastContentType('https://cdn.example.com/ep1.mp4'), 'video/mp4');
});

test('formatCastTime formats mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(formatCastTime(-5), '0:00');
  assert.equal(formatCastTime(0), '0:00');
  assert.equal(formatCastTime(75), '1:15');
  assert.equal(formatCastTime(3661), '1:01:01');
});
