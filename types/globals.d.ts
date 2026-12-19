// Ambient declarations for the zero-build multi-script browser environment.
// Keeps `tsc -p jsconfig.json` (--checkJs --noEmit) accurate without any build step.

declare var BackupMerge: any;
declare var BackupPack: any;
declare var BASE_RECORD_FIELDS: any;
declare var CameraScan: any;
declare var Compliance: any;
declare var CsvImport: any;
declare var DeadlineUtils: any;
declare var EpaRank: any;
declare var FarmFile: any;
declare var FarmScale: any;
declare var FarmStore: any;
declare var FieldMap: any;
declare var I18n: any;
declare var L: any;
declare var LabelOcr: any;
declare var LabelText: any;
declare var LicenseUtils: any;
declare var MixCalc: any;
declare var NwsWeather: any;
declare var SeasonLimits: any;
declare var Shed: any;
declare var SprayWindow: any;
declare var StartPage: any;
declare var STATE_LAWS: Record<string, any>;
declare var STATE_LAWS_RESEARCH_DATE: string;
declare var Tesseract: any;
declare var Units: any;
declare var WorkOrder: any;
declare var ZXing: any;

declare function stateLawReviewBy(dateStr?: string): string;
declare function stateLawIsStale(dateStr?: string, now?: Date): boolean;
declare function stateLawFreshness(dateStr?: string, now?: Date): any;

// Dual browser/Node UMD helper support
declare var module: { exports: any };
declare var require: (id: string) => any;
declare var Buffer: any;
declare module 'crypto';

// Newer / vendor Web APIs used via runtime feature detection
declare class BarcodeDetector {
  constructor(options?: { formats?: string[] });
  static getSupportedFormats(): Promise<string[]>;
  detect(image: ImageBitmapSource): Promise<Array<{ rawValue: string; format: string }>>;
}

interface Window {
  BackupMerge?: any;
  BackupPack?: any;
  CameraScan?: any;
  Compliance?: any;
  CsvImport?: any;
  DeadlineUtils?: any;
  EpaRank?: any;
  FarmFile?: any;
  FarmScale?: any;
  FarmStore?: any;
  FieldMap?: any;
  I18n?: any;
  L?: any;
  LabelOcr?: any;
  LabelText?: any;
  LicenseUtils?: any;
  MixCalc?: any;
  NwsWeather?: any;
  SeasonLimits?: any;
  Shed?: any;
  SprayWindow?: any;
  StartPage?: any;
  Tesseract?: any;
  Units?: any;
  WorkOrder?: any;
  ZXing?: any;
  showSaveFilePicker?: (options?: any) => Promise<any>;
  showOpenFilePicker?: (options?: any) => Promise<any[]>;
  launchQueue?: { setConsumer(cb: (params: { files?: any[] }) => void): void };
}

interface Navigator {
  standalone?: boolean;
  connection?: { saveData?: boolean; effectiveType?: string };
}

interface Error {
  status?: number;
  code?: string;
}
