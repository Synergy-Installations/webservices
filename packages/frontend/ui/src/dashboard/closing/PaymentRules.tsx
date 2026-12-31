"use client";

import { FeatureFieldsForm } from "../settings/FeatureFieldsForm";

/** „Einstellungen“ → „Zahlungen“: when a reminder is suggested. */
export const PaymentRules = () => (
  <>
    <p className="mb-4 max-w-prose text-sm text-gray-600">
      Von selbst geht nichts hinaus: Das Dashboard schlägt nur vor. Die Texte
      der Erinnerung und der Mahnungen stehen unter „Texte“.
    </p>
    <FeatureFieldsForm feature="paymentTracking" />
  </>
);

export default PaymentRules;
