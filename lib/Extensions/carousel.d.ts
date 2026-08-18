import type { proto } from '../../WAProto/index.js';
import type { WAMediaUpload, WAMessage, WAMessageContent } from '../Types/Message.js';
import { type ToshiroButton } from './buttons.js';
export interface CarouselCard {
    image: WAMediaUpload;
    title?: string;
    text?: string;
    footer?: string;
    buttons?: ToshiroButton[];
}
export interface CarouselOptions {
    text: string;
    footer?: string;
    cards: CarouselCard[];
    contextInfo?: proto.IContextInfo;
    quoted?: WAMessage;
}
export interface CarouselSocket {
    relayMessage: (jid: string, message: proto.IMessage, options: any) => Promise<any>;
    ev: {
        emit: (event: any, arg: any) => void;
    };
    user?: {
        id: string;
    };
    waUploadToServer: (...args: any[]) => Promise<any>;
}
export declare const buildCarouselContent: (sock: CarouselSocket, opts: CarouselOptions) => Promise<WAMessageContent>;
export declare const sendCarousel: (sock: CarouselSocket, jid: string, opts: CarouselOptions) => Promise<WAMessage>;
export declare const attachCarouselSupport: <T extends Record<string, any>>(sock: T) => T & {
    sendCarousel: (jid: string, opts: CarouselOptions) => Promise<WAMessage>;
};
//# sourceMappingURL=carousel.d.ts.map

