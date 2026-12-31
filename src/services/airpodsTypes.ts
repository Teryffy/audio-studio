export type AirPodsMode = 'off' | 'transparency' | 'adaptive' | 'anc';

export type AirPodsErrorCode =
  | 'NO_HOST'
  | 'NO_CLI'
  | 'NOT_CONNECTED'
  | 'APP_NOT_RUNNING'
  | 'UNSUPPORTED'
  | 'AMBIGUOUS_DEVICE'
  | 'NO_OP'
  | 'BAD_REQUEST'
  | 'CLI_ERROR'
  | 'TIMEOUT'
  | 'UNSUPPORTED_OS';

export type AirPodsNativeRequest =
  | { action: 'getStatus' }
  | { action: 'setMode'; mode: AirPodsMode }
  | { action: 'setConversationAwareness'; enabled: boolean };

export interface AirPodsStatusResponse {
  ok: boolean;
  mode: AirPodsMode | null;
  conversationAwareness: boolean | null;
  supportedModes: AirPodsMode[];
  error: string | null;
  errorCode: AirPodsErrorCode | null;
  deviceName: string | null;
  conversationAwarenessSupported: boolean;
  canReadStatus: boolean;
  platform: string | null;
}
