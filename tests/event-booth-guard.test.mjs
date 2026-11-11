import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();

test('1. Component files: BoothEntryModal and BoothCancelDialog exist with valid exports', () => {
  const entryModalPath = path.join(projectRoot, 'apps/web/components/BoothEntryModal.tsx');
  const cancelDialogPath = path.join(projectRoot, 'apps/web/components/BoothCancelDialog.tsx');

  assert.ok(fs.existsSync(entryModalPath), 'BoothEntryModal.tsx must exist');
  assert.ok(fs.existsSync(cancelDialogPath), 'BoothCancelDialog.tsx must exist');

  const entryContent = fs.readFileSync(entryModalPath, 'utf8');
  assert.ok(entryContent.includes('export default function BoothEntryModal'), 'BoothEntryModal must export default component');
  assert.ok(entryContent.includes('MODEL_1') && entryContent.includes('MODEL_2'), 'BoothEntryModal must support MODEL_1 and MODEL_2');
  assert.ok(entryContent.includes('onStartSession'), 'BoothEntryModal must handle onStartSession callback');

  const cancelContent = fs.readFileSync(cancelDialogPath, 'utf8');
  assert.ok(cancelContent.includes('export default function BoothCancelDialog'), 'BoothCancelDialog must export default component');
  assert.ok(cancelContent.includes('onKeepShooting') && cancelContent.includes('onConfirmCancel'), 'BoothCancelDialog must handle onKeepShooting and onConfirmCancel');
});

test('2. Kiosk Session Guarding: CamBoothModal prevents casual exit and enforces cancel dialog', () => {
  const boothModalPath = path.join(projectRoot, 'apps/web/components/CamBoothModal.tsx');
  const boothContent = fs.readFileSync(boothModalPath, 'utf8');

  // Verify BoothCancelDialog integration
  assert.ok(boothContent.includes("import BoothCancelDialog from './BoothCancelDialog'"), 'CamBoothModal must import BoothCancelDialog');
  assert.ok(boothContent.includes('showCancelDialog'), 'CamBoothModal must track showCancelDialog state');
  assert.ok(boothContent.includes('handleRequestClose'), 'CamBoothModal must route close requests through handleRequestClose');
  assert.ok(boothContent.includes('handleConfirmCancel'), 'CamBoothModal must handle confirm cancel');

  // Verify Escape key interception via useDialogFocus
  assert.ok(boothContent.includes('useDialogFocus(isOpen, dialogRef, handleRequestClose)'), 'Escape key must trigger handleRequestClose instead of abrupt exit');

  // Verify beforeunload browser tab protection
  assert.ok(boothContent.includes('window.addEventListener(\'beforeunload\', handleBeforeUnload)'), 'Active session must register beforeunload browser warning');

  // Verify Batalkan Sesi button
  assert.ok(boothContent.includes('Batalkan sesi'), 'CamBoothModal must render prominent Batalkan sesi button');
});

test('3. Landing Page: HomePage integrates BoothEntryModal and event photobooth flow', () => {
  const homePagePath = path.join(projectRoot, 'apps/web/app/page.tsx');
  const homeContent = fs.readFileSync(homePagePath, 'utf8');

  assert.ok(homeContent.includes("import BoothEntryModal from '../components/BoothEntryModal'"), 'HomePage must import BoothEntryModal');
  assert.ok(homeContent.includes('isEntryModalOpen') && homeContent.includes('setIsEntryModalOpen'), 'HomePage must track isEntryModalOpen state');
  assert.ok(homeContent.includes('handleStartSession'), 'HomePage must handle session start from confirmation modal');
  assert.ok(homeContent.includes('<BoothEntryModal'), 'HomePage must render BoothEntryModal component');
  assert.ok(homeContent.includes('<CamBoothModal'), 'HomePage must render CamBoothModal with mode support');
});

test('4. Bilingual i18n Dictionary: All entry and cancel guard keys are defined in Indonesian', () => {
  const i18nPath = path.join(projectRoot, 'apps/web/lib/i18n/id.ts');
  const i18nContent = fs.readFileSync(i18nPath, 'utf8');

  const requiredKeys = [
    'Batalkan sesi',
    'Batalkan sesi foto?',
    'Tetap lanjutkan foto',
    'Ya, batalkan sesi',
    'Pengecekan Kamera Langsung',
    'Kamera Siap',
    'Pilih Model Sesi Foto',
    'Model 1: Burst Time',
    'Model 2: Fixed Slot',
    'Mulai Sesi Sekarang',
    'Kembali',
  ];

  for (const key of requiredKeys) {
    assert.ok(i18nContent.includes(`"${key}"`), `id.ts must contain translation for "${key}"`);
  }
});

