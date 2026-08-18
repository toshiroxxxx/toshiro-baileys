/**
 * Toshiro-Baileys Extension: Interactive Buttons Layer
 * ------------------------------------------------------
 * WhatsApp removed server-side support for the legacy `buttonsMessage` /
 * `templateMessage` types for most accounts. The officially supported way
 * to send "buttons" today is via `interactiveMessage.nativeFlowMessage`,
 * which is what the WhatsApp client itself uses (quick replies, URL
 * buttons, call buttons, copy buttons, single/multi select lists).
 *
 * This module gives a friendly, typed API on top of that proto structure
 * so bot authors don't have to hand-build protobuf objects.
 *
 * NOTE: Because this depends on WhatsApp's own backend support for native
 * flow messages, behaviour can vary by account/region/WA version. Always
 * test on the target WhatsApp client build before relying on it in
 * production.
 */
import type { proto } from '../../WAProto/index.js';
import type { WAMessage, WAMessageContent } from '../Types/Message.js';
export interface ReplyButton {
    type: 'reply';
    id: string;
    text: string;
}
export interface UrlButton {
    type: 'url';
    text: string;
    url: string;
    merchantUrl?: string;
}
export interface CallButton {
    type: 'call';
    text: string;
    phoneNumber: string;
}
export interface CopyButton {
    type: 'copy';
    text: string;
    copyCode: string;
}
export interface ListRow {
    id: string;
    title: string;
    description?: string;
}
export interface ListSection {
    title: string;
    rows: ListRow[];
}
export interface ListButton {
    type: 'list';
    text: string;
    sections: ListSection[];
}
export type ToshiroButton = ReplyButton | UrlButton | CallButton | CopyButton | ListButton;
export interface InteractiveButtonOptions {
    /** Main message body text */
    text: string;
    /** Optional header title (bold text above body) */
    title?: string;
    /** Optional header subtitle */
    subtitle?: string;
    /** Optional footer text (small grey text at bottom) */
    footer?: string;
    /** The buttons to render */
    buttons: ToshiroButton[];
    /** Extra contextInfo (mentions, etc.) merged in as-is */
    contextInfo?: proto.IContextInfo;
    /** Reply-quote an existing message, same as sock.sendMessage's `{ quoted }` option */
    quoted?: WAMessage;
}
export declare const buildNativeFlowButton: (btn: ToshiroButton) => proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton;
export declare const buildInteractiveAdditionalNodes: (jid: string) => any[];
/**
 * Builds a raw WAMessageContent (`proto.IMessage`) containing an
 * `interactiveMessage` with a `nativeFlowMessage` of buttons. You can pass
 * this straight into `generateWAMessageFromContent` / `relayMessage`, or
 * just use `sendInteractiveButtons` below which does that for you.
 */
export declare const buildInteractiveButtonsContent: (opts: InteractiveButtonOptions) => WAMessageContent;
/**
 * High level helper: sends an interactive button message to `jid`.
 * Attach this once via `attachButtonSupport(sock)` and then call
 * `sock.sendInteractiveButtons(jid, opts)`.
 */
export declare const sendInteractiveButtons: (sock: {
    relayMessage: (jid: string, message: proto.IMessage, options: any) => Promise<any>;
    ev: {
        emit: (event: any, arg: any) => void;
    };
    user?: {
        id: string;
    };
}, jid: string, opts: InteractiveButtonOptions) => Promise<WAMessage>;
/**
 * Mutates a socket instance in place, adding `sendInteractiveButtons`,
 * `sendReplyButtons`, `sendListMessage`, `sendUrlButton` and
 * `sendCopyButton` convenience methods. Call this right after
 * `makeWASocket(...)`.
 */
export declare const attachButtonSupport: <T extends Record<string, any>>(sock: T) => T & {
    sendInteractiveButtons: (jid: string, opts: InteractiveButtonOptions) => Promise<WAMessage>;
    sendReplyButtons: (jid: string, text: string, buttons: {
        id: string;
        text: string;
    }[], opts?: Partial<InteractiveButtonOptions>) => Promise<WAMessage>;
    sendListMessage: (jid: string, text: string, buttonText: string, sections: ListSection[], opts?: Partial<InteractiveButtonOptions>) => Promise<WAMessage>;
    sendUrlButton: (jid: string, text: string, url: string, buttonText?: string, opts?: Partial<InteractiveButtonOptions>) => Promise<WAMessage>;
    sendCopyButton: (jid: string, text: string, copyCode: string, buttonText?: string, opts?: Partial<InteractiveButtonOptions>) => Promise<WAMessage>;
};
//# sourceMappingURL=buttons.d.ts.map
