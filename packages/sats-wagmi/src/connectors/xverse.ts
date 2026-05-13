import { AddressPurpose, RpcErrorCode, request } from 'sats-connect';
import { base64, hex } from '@scure/base';
import validate, { Network } from 'bitcoin-address-validation';

import { PsbtInputAccounts, SatsConnector } from './base';

declare global {
  interface Window {
    /* @ts-ignore */
    XverseProviders: any;
  }
}

class XverseConnector extends SatsConnector {
  constructor(network: Network) {
    super(network, 'xverse', 'Xverse', 'https://www.xverse.app/');
  }

  async connect(): Promise<void> {
    const response = await request('wallet_connect', null);

    if (response.status === 'error') {
      if (response.error.code === RpcErrorCode.USER_REJECTION) {
        throw new Error('User rejected connect');
      }
      throw new Error(response.error.message);
    }

    const addresses = response.result.addresses;

    const ordinalsItem = addresses.find((a) => a.purpose === AddressPurpose.Ordinals);
    const paymentItem = addresses.find((a) => a.purpose === AddressPurpose.Payment);

    if (!paymentItem) {
      throw new Error('No payment address returned');
    }

    if (!validate(paymentItem.address, this.network)) {
      throw new Error(`Invalid Network. Please switch to Bitcoin ${this.network}.`);
    }

    // P2SH
    this.paymentAddress = paymentItem.address;
    // P2TR
    this.ordinalsAddress = ordinalsItem?.address;
    this.publicKey = paymentItem.publicKey;
  }

  on(): void {}

  removeListener(): void {}

  async isReady() {
    this.ready = !!window.XverseProviders;

    return this.ready;
  }

  async signMessage(message: string): Promise<string> {
    if (!this.paymentAddress) {
      throw new Error('Something went wrong while connecting');
    }

    const response = await request('signMessage', {
      address: this.paymentAddress,
      message
    });

    if (response.status === 'error') {
      if (response.error.code === RpcErrorCode.USER_REJECTION) {
        throw new Error('Canceled');
      }
      throw new Error(response.error.message);
    }

    return response.result.signature;
  }

  async sendToAddress(toAddress: string, amount: number): Promise<string> {
    if (!this.paymentAddress) {
      throw new Error('Something went wrong while connecting');
    }

    const response = await request('sendTransfer', {
      recipients: [{ address: toAddress, amount }]
    });

    if (response.status === 'error') {
      if (response.error.code === RpcErrorCode.USER_REJECTION) {
        throw new Error('Send BTC Transaction canceled');
      }
      throw new Error(response.error.message);
    }

    return response.result.txid;
  }

  async signPsbt(psbtHex: string, psbtInputAccounts: PsbtInputAccounts[]): Promise<string> {
    // https://docs.xverse.app/sats-connect/bitcoin-methods/signpsbt
    if (!this.ordinalsAddress) {
      throw new Error('Something went wrong while connecting');
    }

    const psbtBase64 = base64.encode(hex.decode(psbtHex));

    const signInputs = psbtInputAccounts.reduce<Record<string, number[]>>((acc, { address, signingIndexes }) => {
      acc[address] = acc[address] ? [...acc[address], ...signingIndexes] : signingIndexes;

      return acc;
    }, {});

    const response = await request('signPsbt', {
      psbt: psbtBase64,
      signInputs,
      broadcast: false
    });

    if (response.status === 'error') {
      if (response.error.code === RpcErrorCode.USER_REJECTION) {
        throw new Error('Canceled');
      }
      throw new Error(response.error.message);
    }

    return hex.encode(base64.decode(response.result.psbt));
  }
}

export { XverseConnector };
