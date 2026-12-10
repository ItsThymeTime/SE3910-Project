package com.mockbank.budget.service;

import com.mockbank.budget.domain.BalanceAdjustment;

/**
 * The result of saving a new entry: the entry itself, or the first copy of a repeat.
 *
 * @param repeatCount how many copies a repeat saved, or null for a single entry
 */
public record SavedEntry(BalanceAdjustment first, Integer repeatCount) {
}
