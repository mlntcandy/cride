package com.mlntcandy.cride.neoforge;

import com.mlntcandy.cride.Cride;
import com.mlntcandy.cride.CrideContent;
import com.mlntcandy.cride.CrideClient;
import com.mlntcandy.cride.DevelopmentPeripheralScreen;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.client.event.RegisterMenuScreensEvent;

@EventBusSubscriber(modid = Cride.MOD_ID, bus = EventBusSubscriber.Bus.MOD, value = Dist.CLIENT)
public final class CrideNeoForgeClient {
    private CrideNeoForgeClient() {
    }

    @SubscribeEvent
    public static void registerScreens(RegisterMenuScreensEvent event) {
        CrideClient.init();
        event.register(CrideContent.DEVELOPMENT_MODEM_MENU.get(), DevelopmentPeripheralScreen::new);
    }
}
