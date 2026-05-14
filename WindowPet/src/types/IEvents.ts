import { ISpriteConfig } from "./ISpriteConfig";

export type EventValue =
    | boolean
    | string
    | ISpriteConfig
    | number
    | ExternalPetEventPayload;

export type TRenderEventListener = {
    event: string,
    windowLabel: string,
    payload: {
        dispatchType: DispatchType,
        message: string,
        value: EventValue,
    },
    id: number,
}

export enum EventType {
    SettingWindowToPetOverlay = 'settingWindowToPetOverlay',
    ExternalEventToPetOverlay = 'externalEventToPetOverlay',
}

export enum DispatchType {
    ChangeAppLanguage = 'Change app language',
    ChangeAppTheme = 'Change app theme',
    SwitchAutoWindowStartUp = 'Switch auto window start up',
    SwitchPetAboveTaskbar = 'Switch pet above taskbar',
    SwitchAllowPetInteraction = 'Switch allow pet interaction',
    SwitchAllowPetClimbing = 'Switch allow pet climbing',
    AddPet = 'Add pet',
    RemovePet = 'RemovePet',
    OverridePetScale = 'Override pet scale',
    ChangePetScale = 'Change pet scale',
    TriggerPetBehavior = 'Trigger pet behavior',
}

export interface ExternalPetEventPayload {
    dispatchType?: DispatchType.TriggerPetBehavior;
    eventType: string;
    intensity?: number;
    message?: string;
    targetState?: string;
    source?: string;
    timestamp?: number;
    metadata?: Record<string, unknown>;
}
