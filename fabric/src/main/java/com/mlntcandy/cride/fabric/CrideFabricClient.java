package com.mlntcandy.cride.fabric;

import com.mlntcandy.cride.CrideContent;
import com.mlntcandy.cride.CrideClient;
import com.mlntcandy.cride.DevelopmentPeripheralScreen;
import dev.architectury.registry.menu.MenuRegistry;
import net.fabricmc.api.ClientModInitializer;

public final class CrideFabricClient implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        CrideClient.init();
        MenuRegistry.registerScreenFactory(
            CrideContent.DEVELOPMENT_MODEM_MENU.get(),
            DevelopmentPeripheralScreen::new
        );
    }
}
