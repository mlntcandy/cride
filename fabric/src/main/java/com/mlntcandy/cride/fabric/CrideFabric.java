package com.mlntcandy.cride.fabric;

import com.mlntcandy.cride.Cride;
import com.mlntcandy.cride.CrideContent;
import com.mlntcandy.cride.DevelopmentPeripheralBlockEntity;
import dan200.computercraft.api.peripheral.PeripheralLookup;
import net.fabricmc.api.ModInitializer;

public final class CrideFabric implements ModInitializer {
    @Override
    public void onInitialize() {
        Cride.init();
        PeripheralLookup.get().registerForBlockEntity(
            (entity, side) -> entity.peripheral(),
            CrideContent.DEVELOPMENT_MODEM_ENTITY.get()
        );
    }
}
