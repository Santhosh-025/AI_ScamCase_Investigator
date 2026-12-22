export const CASE_STATUSES = [
  'open',
  'investigating',
  'high_risk',
  'resolved',
] as const;

export type CaseStatus = (typeof CASE_STATUSES)[number];

export const EVIDENCE_TYPES = [
  'screenshot',
  'email',
  'chat',
  'url',
  'invoice',
  'upi',
] as const;

export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const SIGNAL_SEVERITIES = [
  'low',
  'medium',
  'high',
  'critical',
] as const;

export type SignalSeverity = (typeof SIGNAL_SEVERITIES)[number];

export const CASE_VERDICTS = [
  'pending',
  'safe',
  'suspicious',
  'likely_scam',
] as const;

export type CaseVerdict = (typeof CASE_VERDICTS)[number];

export const ROUTING_DECISIONS = [
  'direct_analysis',
  'tool_augmented',
] as const;

export type RoutingDecision = (typeof ROUTING_DECISIONS)[number];

export const ANALYSIS_RUN_STATUSES = [
  'running',
  'completed',
  'failed',
] as const;

export type AnalysisRunStatus = (typeof ANALYSIS_RUN_STATUSES)[number];

export interface KnownBrandDefinition {
  brand: string;
  aliases: string[];
  officialDomains: string[];
  officialUpiHandles?: string[];
}

export const KNOWN_BRANDS: KnownBrandDefinition[] = [
  {
    brand: 'Amazon',
    aliases: ['amazon', 'amazon support', 'amazon pay', 'amazon prime', 'amzn'],
    officialDomains: ['amazon.com', 'amazon.in', 'amazon.co.uk', 'amazon.de', 'amzn.to', 'amazonpay.in'],
    officialUpiHandles: ['apl', 'amazonpay'],
  },
  {
    brand: 'PayPal',
    aliases: ['paypal', 'paypal support', 'paypal billing'],
    officialDomains: ['paypal.com', 'paypal.me'],
  },
  {
    brand: 'Apple',
    aliases: ['apple', 'apple support', 'icloud', 'app store'],
    officialDomains: ['apple.com', 'icloud.com'],
  },
  {
    brand: 'Google',
    aliases: ['google', 'google pay', 'gpay', 'gmail', 'google support'],
    officialDomains: ['google.com', 'pay.google.com', 'accounts.google.com'],
    officialUpiHandles: ['okaxis', 'okhdfcbank', 'okicici', 'oksbi'],
  },
  {
    brand: 'Microsoft',
    aliases: ['microsoft', 'microsoft support', 'office 365', 'outlook'],
    officialDomains: ['microsoft.com', 'live.com', 'outlook.com', 'office.com'],
  },
  {
    brand: 'WhatsApp',
    aliases: ['whatsapp', 'whatsapp support'],
    officialDomains: ['whatsapp.com', 'wa.me'],
  },
  {
    brand: 'HDFC Bank',
    aliases: ['hdfc', 'hdfc bank', 'hdfc support'],
    officialDomains: ['hdfcbank.com'],
  },
  {
    brand: 'SBI',
    aliases: ['sbi', 'state bank of india', 'yono sbi'],
    officialDomains: ['sbi.co.in', 'onlinesbi.sbi'],
  },
  {
    brand: 'ICICI Bank',
    aliases: ['icici', 'icici bank', 'imobile'],
    officialDomains: ['icicibank.com'],
  },
  {
    brand: 'Flipkart',
    aliases: ['flipkart', 'flipkart support'],
    officialDomains: ['flipkart.com'],
  },
  {
    brand: 'DHL',
    aliases: ['dhl', 'dhl express'],
    officialDomains: ['dhl.com'],
  },
  {
    brand: 'FedEx',
    aliases: ['fedex', 'fedex delivery'],
    officialDomains: ['fedex.com'],
  },
  {
    brand: 'Chase',
    aliases: ['chase', 'chase bank', 'jpmorgan chase'],
    officialDomains: ['chase.com'],
  },
  {
    brand: 'Netflix',
    aliases: ['netflix', 'netflix billing'],
    officialDomains: ['netflix.com'],
  },
];

export const SUSPICIOUS_TLDS = new Set([
  'xyz',
  'top',
  'click',
  'link',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'buzz',
  'work',
  'support',
  'rest',
  'icu',
  'live',
  'shop',
  'online',
  'site',
  'vip',
  'club',
  'loan',
  'win',
]);
