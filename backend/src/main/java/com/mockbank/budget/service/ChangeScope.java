package com.mockbank.budget.service;

/** How far a delete (or edit) reaches inside a repeat: just the chosen copy, or it and every later copy. */
public enum ChangeScope {
    ONE, FUTURE;

    /** Null or "ONE" is ONE, "FUTURE" is FUTURE; anything else throws with {@code unknownMessage}. */
    public static ChangeScope parse(String value, String unknownMessage) {
        if (value == null || "ONE".equals(value)) {
            return ONE;
        }
        if ("FUTURE".equals(value)) {
            return FUTURE;
        }
        throw new IllegalArgumentException(unknownMessage);
    }
}
