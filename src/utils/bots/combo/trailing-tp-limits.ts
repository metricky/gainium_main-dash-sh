/** Combo TP uses profit percentage points; DCA TP uses price percentages. */
export const takeProfitTrailingMax = (isCombo = false): number =>
  isCombo ? 250 : 10;
