import { TezosToolkit } from '@taquito/taquito';
import { InMemorySigner } from '@taquito/signer';
import { ethers } from 'ethers';
import fs from 'fs';

export const K = JSON.parse(fs.readFileSync('/tmp/sprinklerx-spike/keys.json', 'utf8'));
export const MRPC = 'https://michelson.previewnet.tezosx.nomadic-labs.com';
export const ERPC = 'https://evm.previewnet.tezosx.nomadic-labs.com';
export const GW_EVM = '0xff00000000000000000000000000000000000007';
export const GW_TZ = 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw';
export const tz = new TezosToolkit(MRPC);
tz.setProvider({ signer: await InMemorySigner.fromSecretKey(K.tzKey) });
export const provider = new ethers.JsonRpcProvider(ERPC, 128064);
export const evm = new ethers.Wallet(K.evmKey, provider);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
