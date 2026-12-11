/* global b4aSettings */
/*
 * Copyright (c) 2016-present, Parse, LLC
 * All rights reserved.
 *
 * This source code is licensed under the license found in the LICENSE file in
 * the root directory of this source tree.
 */
import React, { useEffect, useRef, useState } from 'react';
import { initializePaddle } from '@paddle/paddle-js';
import B4aModal from 'components/B4aModal/B4aModal.react';
import Button from 'components/Button/Button.react';
import { getBack4app2 } from 'lib/back4app2Client';
import { DAILY_FREE_CREDITS } from './AgentKeyDialog.react';
import styles from './Agent.scss';

// Managed V4 spends the account's Agents (V5) credits, so more credits are
// bought exactly as in the V5 dashboard:
//  - a paid account adds a credit pack: `buyAddon`, charged now to the card on
//    file (no checkout);
//  - a Free account upgrades to Starter through Paddle's inline checkout.
//
// Agents are billed by their OWN Paddle account, not the one App Settings →
// Plan usage uses — hence their own token and price. Both are public (they ship
// in the browser); the fallbacks are V5's sandbox values, so homolog and local
// work without setup. Production must set the AGENTS_PADDLE_* settings.
const AGENTS_PADDLE_CLIENT_TOKEN =
  (typeof b4aSettings !== 'undefined' && b4aSettings.AGENTS_PADDLE_CLIENT_TOKEN) ||
  'test_6f65a023ba979434634cacb80dd';
const AGENTS_PADDLE_ENV =
  (typeof b4aSettings !== 'undefined' && b4aSettings.AGENTS_PADDLE_ENV) ||
  (AGENTS_PADDLE_CLIENT_TOKEN.startsWith('live_') ? 'production' : 'sandbox');
const AGENTS_PADDLE_PRICE_STARTER =
  (typeof b4aSettings !== 'undefined' && b4aSettings.AGENTS_PADDLE_PRICE_PRO) ||
  'pri_01m00c6tz63vbrr25d2yn7q82q';

// Same catalog and prices as the V5 dashboard (the server does not expose them).
export const STARTER_PRICE = 9.99;
export const STARTER_CREDITS = 50;
const CREDIT_PACKS = [
  { product: 'credit_pack', credits: 100, price: 10 },
  { product: 'credit_pack_500', credits: 500, price: 50 },
  { product: 'credit_pack_1000', credits: 1000, price: 100 },
];
// The 500 and 1000 packs are sold through Stripe only.
const packsFor = provider => (provider === 'STRIPE' ? CREDIT_PACKS : CREDIT_PACKS.slice(0, 1));

const CHECKOUT_FRAME_CLASS = 'agents-paddle-checkout';

function errorText(e, fallback) {
  return (e && e.message) || fallback;
}

// Paid account: pick a pack, charge it to the card on file.
function CreditPackModal({ provider, onClose, onPurchased }) {
  const packs = packsFor(provider);
  const [product, setProduct] = useState(packs[0].product);
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState(null);
  const pack = packs.find(p => p.product === product) || packs[0];

  const buy = async () => {
    setBuying(true);
    setError(null);
    try {
      await getBack4app2().buyAddon(pack.product);
      onPurchased(`Credit pack added: +${pack.credits} credits/month.`);
    } catch (e) {
      setError(errorText(e, 'Could not add the credit pack. Try again.'));
      setBuying(false);
    }
  };

  return (
    <B4aModal
      type={B4aModal.Types.DEFAULT}
      title="Add a credit pack?"
      subtitle="You're out of credits"
      buttonsInCenter={true}
      confirmText={buying ? 'Adding…' : `Pay $${pack.price} & add`}
      progress={buying}
      disabled={buying}
      canCancel={!buying}
      onConfirm={buy}
      onCancel={onClose}
    >
      <div className={styles.creditsModalBody}>
        {packs.length > 1 ? (
          <div className={styles.creditsPackList}>
            {packs.map(p => (
              <label key={p.product} className={styles.creditsPackOption}>
                <input
                  type="radio"
                  name="creditPack"
                  checked={p.product === product}
                  onChange={() => setProduct(p.product)}
                  disabled={buying}
                />
                <span>+{p.credits} credits/month</span>
                <strong>${p.price}/mo</strong>
              </label>
            ))}
          </div>
        ) : (
          <p className={styles.subtitleModal}>
            Adds <strong>+{pack.credits} credits/month</strong> to the credits you share with
            Back4App Agents, for ${pack.price}/month.
          </p>
        )}
        <ul className={styles.creditsModalList}>
          <li>Charged today to the card on file, then renews with your plan.</li>
          <li>Renews monthly until you remove it in your Agents billing.</li>
        </ul>
        {error ? <div className={styles.creditsModalError}>{error}</div> : null}
      </div>
    </B4aModal>
  );
}

// Free account, step 2: Paddle's inline checkout for Starter.
function StarterCheckout({ onBack, onPurchased }) {
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const opened = useRef(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // Paddle.js keeps ONE global instance: initializing again swaps in the
        // Agents token (Plan usage may have initialized it with another one).
        const paddle = await initializePaddle({
          token: AGENTS_PADDLE_CLIENT_TOKEN,
          environment: AGENTS_PADDLE_ENV,
          eventCallback: event => {
            if (!active) { return; }
            if (event.name === 'checkout.loaded') {
              setLoading(false);
            } else if (event.name === 'checkout.completed') {
              const transactionId = event.data && event.data.transaction_id;
              // Applies the subscription now; if Paddle is not there yet the
              // webhook finishes it — never an error for the buyer.
              getBack4app2()
                .confirmPaddleCheckout(transactionId)
                .catch(() => undefined)
                .finally(() => onPurchased('Welcome to Starter! Your credits are ready.'));
            }
          },
        });
        if (!active || opened.current) { return; }
        if (!paddle) { throw new Error('Paddle could not be loaded.'); }
        // One Back4App account ⇒ one Paddle customer: lock the email to it.
        let customerId;
        try {
          customerId = await getBack4app2().ensurePaddleCustomer();
        } catch (e) {
          customerId = undefined;
        }
        if (!active || !document.querySelector(`.${CHECKOUT_FRAME_CLASS}`)) { return; }
        opened.current = true;
        paddle.Checkout.open({
          items: [{ priceId: AGENTS_PADDLE_PRICE_STARTER, quantity: 1 }],
          customer: customerId ? { id: customerId } : undefined,
          settings: {
            displayMode: 'inline',
            theme: 'light',
            locale: 'en',
            variant: 'one-page',
            allowLogout: false,
            frameTarget: CHECKOUT_FRAME_CLASS,
            frameInitialHeight: '450',
            frameStyle: 'width: 100%; min-width: 312px; background-color: transparent; border: none;',
          },
        });
      } catch (e) {
        if (active) {
          setError(errorText(e, 'Could not open the checkout. Try again.'));
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
      if (opened.current && window.Paddle && window.Paddle.Checkout) {
        try { window.Paddle.Checkout.close(); } catch (e) { /* already closed */ }
      }
    };
  }, []);

  return (
    <B4aModal
      type={B4aModal.Types.DEFAULT}
      title="Upgrade to Starter"
      subtitle={`$${STARTER_PRICE}/month · ${STARTER_CREDITS} credits/month`}
      width={600}
      onCancel={onBack}
      customFooter={
        <div className={styles.creditsModalFooter}>
          <Button value="Back" color="white" width="auto" onClick={onBack} />
        </div>
      }
    >
      <div className={styles.creditsCheckout}>
        {loading && !error ? <div className={styles.subtitleModal}>Loading the secure checkout…</div> : null}
        {error ? <div className={styles.creditsModalError}>{error}</div> : null}
        <div className={CHECKOUT_FRAME_CLASS} />
      </div>
    </B4aModal>
  );
}

// Free account, step 1: the offer.
function StarterOffer({ onUpgrade, onClose }) {
  return (
    <B4aModal
      type={B4aModal.Types.DEFAULT}
      title="Keep building"
      subtitle="Today's free credits are used up"
      buttonsInCenter={true}
      confirmText={`Upgrade for $${STARTER_PRICE}/mo`}
      cancelText="Not now"
      onConfirm={onUpgrade}
      onCancel={onClose}
    >
      <div className={styles.creditsModalBody}>
        <p className={styles.subtitleModal}>
          <strong>Starter</strong> — ${STARTER_PRICE}/month
        </p>
        <ul className={styles.creditsModalList}>
          <li>{STARTER_CREDITS} AI credits every month, plus your {DAILY_FREE_CREDITS} free daily</li>
          <li>Shared with your Back4App Agents account</li>
          <li>Access to the most capable AI models</li>
          <li>Cancel any time</li>
        </ul>
      </div>
    </B4aModal>
  );
}

/**
 * Out of credits: a credit pack for a paid account, the Starter plan for a
 * Free one. `onPurchased(message)` runs after a successful purchase.
 */
export default function AgentCreditsModal({ isPaid, provider, onClose, onPurchased }) {
  const [step, setStep] = useState('offer');
  if (isPaid) {
    return <CreditPackModal provider={provider} onClose={onClose} onPurchased={onPurchased} />;
  }
  return step === 'checkout' ? (
    <StarterCheckout onBack={() => setStep('offer')} onPurchased={onPurchased} />
  ) : (
    <StarterOffer onUpgrade={() => setStep('checkout')} onClose={onClose} />
  );
}
