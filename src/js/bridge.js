// HTML の onclick などから呼ぶ関数を window に公開する。
// ES Modules の関数はグローバルにならないため，インラインのイベント属性で使う関数はここに登録する。
// 登録漏れは npm test（tests/handlers.test.js）で検出できる
import { snoozeDataSafetyBanner } from './backup/data-safety.js';
import { exportData, shareExportData } from './backup/export.js';
import { exportAllCategoryDef, exportStoreDef } from './categories/category-io.js';
import { resetLargeDefToDefault } from './categories/large-def.js';
import {
  closeLargeEditor, openAddLargeModal, openLargeEditorFromSettings, saveLargeCategory, saveMiddleToLarge,
  saveMoveMiddle,
} from './categories/large-editor.js';
import {
  deleteSmallCategory, openEditSmallModal, saveMiddleCategory, saveSmallCategory,
} from './categories/small-editor.js';
import { closeModal } from './core/navigation.js';
import { saveGeminiModel } from './gemini/models.js';
import { calChangeMonth, switchHistoryView } from './history/calendar.js';
import { clearHistorySearch, onHistorySearchInput, setHistorySort } from './history/history-list.js';
import {
  addIncomeCatItem, closeIncomeCatEditor, deleteIncomeCatItem, openEditIncomeCatModal,
  openIncomeCatEditorFromSettings, saveIncomeCatRename,
} from './income/income-editor.js';
import { exportIncomeCategories, importIncomeCategoriesFromFile } from './income/income-io.js';
import { addItemsToCurrentReceipt, cancelManualEditTarget } from './manual/add-to-receipt.js';
import {
  toggleManualCatDropdown, toggleManualMidDropdown, toggleManualSmallDropdown,
} from './manual/manual-category.js';
import { clearManualEntry, manualDateShift, setManualEntryType } from './manual/manual-entry.js';
import { addManualItem, deleteManualItem, syncManualPricePlaceholder } from './manual/manual-items.js';
import { saveManualReceipt } from './manual/manual-save.js';
import { changeManualSplitCount, toggleManualSplit } from './manual/manual-split.js';
import {
  bulkRecatStatsList, cancelBulkRecategorize, startBulkRecategorize,
} from './recat/bulk-recategorize.js';
import { onLargeCategoryChange, onMiddleCategoryChange } from './receipts/category-select.js';
import {
  backFromDetail, changeSplitCount, closeStatsDetail, toggleSplit,
} from './receipts/receipt-detail.js';
import {
  deleteCurrentItem, deleteCurrentReceipt, openItemEditModal, openReceiptEditModal, saveItemEdit,
  saveReceiptEdit,
} from './receipts/receipt-edit.js';
import { analyzeReceipt } from './scan/analyze.js';
import { stopAutoSaveByUser } from './scan/auto-save.js';
import { openPreviewAddItem, openPreviewItemEdit, openPreviewReceiptEdit } from './scan/preview-edit.js';
import { changeScanSplitCount, saveReceipt, toggleScanSplit } from './scan/scan-result.js';
import { onFileSelected, onMultiFileSelected, resetUpload, setMode } from './scan/upload.js';
import { saveApiKey, skipApiKey } from './settings/api-key.js';
import { onPrefChange, resetPrefs } from './settings/prefs.js';
import { closeSettings, openSettingsWithHistory } from './settings/settings-modal.js';
import { setTheme } from './settings/theme.js';
import { reloadLatestVersion } from './settings/version-info.js';
import { drillUp } from './stats/drill.js';
import {
  applyCustomPeriod, applyYearMonth, jumpToCurrentMonth, jumpToCurrentWeek, jumpToCurrentYear,
  openCustomPeriodModal, setPeriod, shiftPeriod,
} from './stats/period.js';
import { setChartType, setGroupMode, setStatType } from './stats/stats-controls.js';
import { applyYearly, closeYearlyDetail, setYearlyChartType } from './stats/yearly.js';
import { _finishStoreAddConfirm, addStoreFromButton, confirmStoreAdd } from './stores/store-add.js';
import {
  closeStoreEditor, deleteStoreDef, openAddStoreModal, openEditStoreModal, openStoreEditorFromSettings,
  saveStoreDef,
} from './stores/store-editor.js';
import {
  onStoreSearchBlur, onStoreSearchInput, onStoreSearchKeydown, openStoreDropdown, toggleStoreDropdown,
} from './stores/store-picker.js';
import { toggleTrackParent, toggleTrackUnitPrice } from './track/track-chart.js';
import { testSaveChime } from './ui/sound.js';
import { switchTab } from './ui/tabs.js';
import {
  cancelDeleteAuth, clearDeleteLock, openDeleteLockModal, registerDeleteBiometric, runDeleteAuthBiometric,
  saveDeleteLockPassword, submitDeleteAuthPassword,
} from './users/delete-lock.js';
import { addUser, deleteUser, openUserModalWithHistory } from './users/users.js';
import { _finishWipeConfirm, wipeCurrentUserData } from './users/wipe-data.js';
import { debugTrack } from './track/track-aggregate.js';
import { kakeiboDebugLog } from './ui/notice.js';

export function exposeHandlers() {
  Object.assign(window, {
    // backup/data-safety
    snoozeDataSafetyBanner,
    // backup/export
    exportData, shareExportData,
    // categories/category-io
    exportAllCategoryDef, exportStoreDef,
    // categories/large-def
    resetLargeDefToDefault,
    // categories/large-editor
    openLargeEditorFromSettings, closeLargeEditor, openAddLargeModal, saveLargeCategory,
    saveMiddleToLarge, saveMoveMiddle,
    // categories/small-editor
    saveMiddleCategory, openEditSmallModal, saveSmallCategory, deleteSmallCategory,
    // core/navigation
    closeModal,
    // gemini/models
    saveGeminiModel,
    // history/calendar
    switchHistoryView, calChangeMonth,
    // history/history-list
    onHistorySearchInput, clearHistorySearch, setHistorySort,
    // income/income-editor
    openIncomeCatEditorFromSettings, closeIncomeCatEditor, addIncomeCatItem, openEditIncomeCatModal,
    saveIncomeCatRename, deleteIncomeCatItem,
    // income/income-io
    exportIncomeCategories, importIncomeCategoriesFromFile,
    // manual/add-to-receipt
    addItemsToCurrentReceipt, cancelManualEditTarget,
    // manual/manual-category
    toggleManualCatDropdown, toggleManualMidDropdown, toggleManualSmallDropdown,
    // manual/manual-entry
    setManualEntryType, clearManualEntry, manualDateShift,
    // manual/manual-items
    syncManualPricePlaceholder, addManualItem, deleteManualItem,
    // manual/manual-save
    saveManualReceipt,
    // manual/manual-split
    toggleManualSplit, changeManualSplitCount,
    // recat/bulk-recategorize
    bulkRecatStatsList, startBulkRecategorize, cancelBulkRecategorize,
    // receipts/category-select
    onLargeCategoryChange, onMiddleCategoryChange,
    // receipts/receipt-detail
    toggleSplit, changeSplitCount, closeStatsDetail, backFromDetail,
    // receipts/receipt-edit
    openReceiptEditModal, saveReceiptEdit, openItemEditModal, saveItemEdit, deleteCurrentItem,
    deleteCurrentReceipt,
    // scan/analyze
    analyzeReceipt,
    // scan/auto-save
    stopAutoSaveByUser,
    // scan/preview-edit
    openPreviewReceiptEdit, openPreviewItemEdit, openPreviewAddItem,
    // scan/scan-result
    toggleScanSplit, changeScanSplitCount, saveReceipt,
    // scan/upload
    setMode, onFileSelected, onMultiFileSelected, resetUpload,
    // settings/api-key
    skipApiKey, saveApiKey,
    // settings/prefs
    onPrefChange, resetPrefs,
    // settings/settings-modal
    openSettingsWithHistory, closeSettings,
    // settings/theme
    setTheme,
    // settings/version-info
    reloadLatestVersion,
    // stats/drill
    drillUp,
    // stats/period
    setPeriod, shiftPeriod, jumpToCurrentMonth, jumpToCurrentWeek, jumpToCurrentYear,
    applyYearMonth, openCustomPeriodModal, applyCustomPeriod,
    // stats/stats-controls
    setStatType, setGroupMode, setChartType,
    // stats/yearly
    applyYearly, setYearlyChartType, closeYearlyDetail,
    // stores/store-add
    _finishStoreAddConfirm, addStoreFromButton, confirmStoreAdd,
    // stores/store-editor
    openStoreEditorFromSettings, openAddStoreModal, openEditStoreModal, saveStoreDef,
    deleteStoreDef, closeStoreEditor,
    // stores/store-picker
    openStoreDropdown, toggleStoreDropdown, onStoreSearchInput, onStoreSearchKeydown,
    onStoreSearchBlur,
    // track/track-chart
    toggleTrackUnitPrice, toggleTrackParent,
    // ui/sound
    testSaveChime,
    // ui/tabs
    switchTab,
    // users/delete-lock
    cancelDeleteAuth, runDeleteAuthBiometric, submitDeleteAuthPassword, openDeleteLockModal,
    registerDeleteBiometric, saveDeleteLockPassword, clearDeleteLock,
    // users/users
    addUser, deleteUser, openUserModalWithHistory,
    // users/wipe-data
    _finishWipeConfirm, wipeCurrentUserData,
    // 開発者ツールのコンソールから使う調査用
    kakeiboDebugLog, debugTrack,
  });
}
