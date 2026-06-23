package com.mlntcandy.cride.neoforge;

import com.mlntcandy.cride.Cride;
import com.mlntcandy.cride.CrideContent;
import dan200.computercraft.api.peripheral.PeripheralCapability;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.capabilities.RegisterCapabilitiesEvent;

@Mod(Cride.MOD_ID)
public final class CrideNeoForge {
    public CrideNeoForge(IEventBus modBus) {
        Cride.init();
        modBus.addListener((RegisterCapabilitiesEvent event) -> event.registerBlockEntity(
            PeripheralCapability.get(),
            CrideContent.DEVELOPMENT_MODEM_ENTITY.get(),
            (entity, side) -> entity.peripheral()
        ));
    }
}
