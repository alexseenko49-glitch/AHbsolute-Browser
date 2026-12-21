import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyInput, buildSearchUrl, resolveInput, suggestUrl, parseSuggestions, displayUrl } from '../ui/search.js';

const url = (s) => {
  const r = classifyInput(s);
  assert.equal(r.type, 'url', `${s} should be a URL, got ${JSON.stringify(r)}`);
  return r.url;
};
const search = (s) => {
  const r = classifyInput(s);
  assert.equal(r.type, 'search', `${s} should be a search, got ${JSON.stringify(r)}`);
  return r.query;
};

test('URLs are detected', () => {
  assert.equal(url('example.com'), 'https://example.com/');
  assert.equal(url('www.example.com/path?q=1#x'), 'https://www.example.com/path?q=1#x');
  assert.equal(url('https://example.com'), 'https://example.com/');
  assert.equal(url('http://example.com/a b'.replace(' ', '%20')), 'http://example.com/a%20b');
  assert.equal(url('localhost:3000'), 'http://localhost:3000/');
  assert.equal(url('localhost'), 'http://localhost/');
  assert.equal(url('192.168.0.1'), 'http://192.168.0.1/');
  assert.equal(url('10.0.0.1:8080/admin'), 'http://10.0.0.1:8080/admin');
  assert.equal(url('example.com:8443'), 'https://example.com:8443/');
  assert.equal(url('яндекс.рф'), 'https://xn--d1acpjx3f.xn--p1ai/');
  assert.equal(url('sub.domain.co.uk'), 'https://sub.domain.co.uk/');
});

test('internal pages', () => {
  assert.equal(url('ahb://settings'), 'ahb://settings');
  assert.equal(url('ahb:history'), 'ahb://history');
  assert.equal(url('about:bookmarks'), 'ahb://bookmarks');
  assert.equal(search('ahb://chrome'), 'ahb://chrome', 'the browser chrome page is not navigable');
  assert.equal(url('about:blank'), 'about:blank');
});

test('queries are detected', () => {
  assert.equal(search('weather'), 'weather');
  assert.equal(search('погода в москве'), 'погода в москве');
  assert.equal(search('how to use node.js'), 'how to use node.js');
  assert.equal(search('node.js'), 'node.js', '.js is not a TLD we accept? -> falls back to search');
  assert.equal(search('javascript:alert(1)'), 'javascript:alert(1)', 'dangerous schemes are never navigated');
  assert.equal(search('? example.com'), 'example.com', '? prefix forces search');
  assert.equal(search('1.5'), '1.5');
  assert.equal(classifyInput('   ').type, 'empty');
});

test('search URL building for every engine', () => {
  assert.equal(buildSearchUrl({ engine: 'google' }, 'cats & dogs'), 'https://www.google.com/search?q=cats+%26+dogs');
  assert.equal(buildSearchUrl({ engine: 'yandex' }, 'погода'), 'https://yandex.ru/search/?text=%D0%BF%D0%BE%D0%B3%D0%BE%D0%B4%D0%B0');
  assert.equal(buildSearchUrl({ engine: 'bing' }, 'a'), 'https://www.bing.com/search?q=a');
  assert.equal(buildSearchUrl({ engine: 'duckduckgo' }, 'a b'), 'https://duckduckgo.com/?q=a+b');
  assert.equal(buildSearchUrl({ engine: 'custom', customTemplate: 'https://s.example/find/%s?again=%s' }, 'x'), 'https://s.example/find/x?again=x');
  assert.equal(buildSearchUrl({ engine: 'custom', customTemplate: '' }, 'x'), 'https://www.google.com/search?q=x', 'invalid custom → google');
  assert.equal(buildSearchUrl({ engine: 'unknown' }, 'x'), 'https://www.google.com/search?q=x');
});

test('resolveInput', () => {
  assert.equal(resolveInput('github.com', { engine: 'google' }), 'https://github.com/');
  assert.equal(resolveInput('hello world', { engine: 'duckduckgo' }), 'https://duckduckgo.com/?q=hello+world');
  assert.equal(resolveInput('', { engine: 'google' }), null);
});

test('suggestions', () => {
  assert.match(suggestUrl({ engine: 'google' }, 'a b'), /suggestqueries\.google\.com.*q=a%20b/);
  assert.equal(suggestUrl({ engine: 'custom' }, 'x'), null);
  assert.deepEqual(parseSuggestions('["q",["a","b",3]]'), ['a', 'b']);
  assert.deepEqual(parseSuggestions([{ phrase: 'x' }, { phrase: 'y' }]), ['x', 'y']);
  assert.deepEqual(parseSuggestions('garbage'), []);
});

test('displayUrl', () => {
  assert.equal(displayUrl('https://example.com/'), 'example.com');
  assert.equal(displayUrl('http://example.com/'), 'http://example.com/');
  assert.equal(displayUrl('ahb://newtab'), '');
  assert.equal(displayUrl('ahb://settings'), 'ahb://settings');
});
