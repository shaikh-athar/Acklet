package com.code.acklet.cloud;

/**
 * Lifecycle statuses for connected external cloud storage accounts.
 */
public enum CloudConnectionStatus {
    CONNECTED,
    EXPIRED,
    RECONNECT_REQUIRED,
    DISCONNECTED
}
