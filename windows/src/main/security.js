'use strict';
// Session hardening: permission prompts, privacy headers, downloads, and
// global web-contents guards. Follows the Electron security checklist.
const { app, session, dialog, BaseWindow } = require('electron');
const protocol = require('./protocol');

const PRIVATE_PARTITION = 'ahb-private'; // no "persist:" prefix → in-memory only
const configured = new WeakSet();
const privacyState = { doNotTrack: true, blockThirdPartyCookies: false };

// Permissions granted per origin for this run ("origin|permission" → boolean).
const decisions = new Map();
const ALWAYS_ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'window-management']);
const ASK = new Set(['media', 'geolocation', 'notifications', 'midi', 'midiSysex', 'display-capture', 'clipboard-read', 'idle-detection', 'speaker-selection']);

function permissionLabel(p, details) {
  const ru = {
    media: details?.mediaTypes?.includes('video') ? 'камеру и микрофон' : 'микрофон',
    geolocation: 'ваше местоположение',
    notifications: 'показ уведомлений',
    midi: 'MIDI-устройства',
    midiSysex: 'MIDI-устройства',
    'display-capture': 'захват экрана',
    'clipboard-read': 'чтение буфера обмена',
    'idle-detection': 'определение бездействия',
    'speaker-selection': 'выбор динамиков',
  };
  return ru[p] || p;
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

/** Rough registrable domain ("a.b.example.co.uk" → "example.co.uk"-ish). */
function siteOf(host) {
  const parts = String(host).split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const sld = parts[parts.length - 2];
  const twoLevel = sld.length <= 3 && parts[parts.length - 1].length === 2; // co.uk, com.ru …
  return parts.slice(twoLevel ? -3 : -2).join('.');
}

function setupSession(ses, services) {
  if (configured.has(ses)) return ses;
  configured.add(ses);
  protocol.installOn(ses);

  ses.setPermissionRequestHandler(async (wc, permission, callback, details) => {
    const origin = originOf(details.requestingUrl || wc.getURL());
    if (origin.startsWith('ahb:') || origin === 'null' || !origin) return callback(false);
    if (ALWAYS_ALLOW.has(permission)) return callback(true);
    if (!ASK.has(permission)) return callback(false);
    const key = `${ses === session.defaultSession ? 'd' : 'p'}|${origin}|${permission}`;
    if (decisions.has(key)) return callback(decisions.get(key));
    const win = BaseWindow.getAllWindows().find((w) => w.isFocused()) || BaseWindow.getAllWindows()[0];
    const { response, checkboxChecked } = await dialog.showMessageBox(win, {
      type: 'question',
      title: 'AHbsolute Browser',
      message: `${origin} запрашивает доступ: ${permissionLabel(permission, details)}`,
      detail: 'Разрешение действует до закрытия браузера.',
      buttons: ['Разрешить', 'Блокировать'],
      defaultId: 1,
      cancelId: 1,
      checkboxLabel: 'Запомнить для этого сайта',
      checkboxChecked: true,
    });
    const allow = response === 0;
    if (checkboxChecked) decisions.set(key, allow);
    callback(allow);
  });
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    if (ALWAYS_ALLOW.has(permission)) return true;
    const key = `${ses === session.defaultSession ? 'd' : 'p'}|${originOf(requestingOrigin)}|${permission}`;
    return decisions.get(key) === true;
  });
  // No WebUSB/HID/serial/bluetooth device access in v1.
  ses.setDevicePermissionHandler(() => false);

  // Privacy headers & optional third-party cookie blocking.
  ses.webRequest.onBeforeSendHeaders((details, cb) => {
    const headers = details.requestHeaders;
    if (privacyState.doNotTrack) {
      headers.DNT = '1';
      headers['Sec-GPC'] = '1';
    }
    if (privacyState.blockThirdPartyCookies && isThirdParty(details)) delete headers.Cookie;
    cb({ requestHeaders: headers });
  });
  ses.webRequest.onHeadersReceived((details, cb) => {
    if (privacyState.blockThirdPartyCookies && isThirdParty(details) && details.responseHeaders) {
      for (const k of Object.keys(details.responseHeaders)) if (k.toLowerCase() === 'set-cookie') delete details.responseHeaders[k];
    }
    cb({ responseHeaders: details.responseHeaders });
  });

  ses.on('will-download', (_e, item, wc) => services.trackDownload(item, wc));
  ses.setSpellCheckerLanguages?.(['ru', 'en-US']);
  return ses;
}

function isThirdParty(details) {
  if (details.resourceType === 'mainFrame') return false;
  const top = details.webContents?.getURL?.() || details.referrer;
  if (!top) return false;
  try {
    return siteOf(new URL(top).hostname) !== siteOf(new URL(details.url).hostname);
  } catch {
    return false;
  }
}

function applyPrivacy(config) {
  privacyState.doNotTrack = config.privacy.doNotTrack;
  privacyState.blockThirdPartyCookies = config.privacy.blockThirdPartyCookies;
}

function privateSession(services) {
  return setupSession(session.fromPartition(PRIVATE_PARTITION, { cache: false }), services);
}

/** Global guards for every WebContents the app ever creates. */
function hardenWebContents() {
  app.on('web-contents-created', (_e, contents) => {
    // <webview> is never used by AHbsolute.
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });
}

module.exports = { setupSession, privateSession, applyPrivacy, hardenWebContents, PRIVATE_PARTITION, siteOf };
