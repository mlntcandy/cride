package com.mlntcandy.cride;

import dev.architectury.registry.menu.MenuRegistry;
import dev.architectury.registry.registries.DeferredRegister;
import dev.architectury.registry.registries.RegistrySupplier;
import net.minecraft.core.registries.Registries;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockBehaviour;

public final class CrideContent {
    private static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(Cride.MOD_ID, Registries.BLOCK);
    private static final DeferredRegister<Item> ITEMS = DeferredRegister.create(Cride.MOD_ID, Registries.ITEM);
    private static final DeferredRegister<BlockEntityType<?>> BLOCK_ENTITIES = DeferredRegister.create(Cride.MOD_ID, Registries.BLOCK_ENTITY_TYPE);
    private static final DeferredRegister<MenuType<?>> MENUS = DeferredRegister.create(Cride.MOD_ID, Registries.MENU);

    public static final RegistrySupplier<DevelopmentPeripheralBlock> DEVELOPMENT_MODEM = BLOCKS.register(
        "development_modem",
        () -> new DevelopmentPeripheralBlock(BlockBehaviour.Properties.of().strength(2.0f).sound(SoundType.METAL))
    );
    public static final RegistrySupplier<Item> DEVELOPMENT_MODEM_ITEM = ITEMS.register(
        "development_modem",
        () -> new BlockItem(DEVELOPMENT_MODEM.get(), new Item.Properties())
    );
    public static final RegistrySupplier<BlockEntityType<DevelopmentPeripheralBlockEntity>> DEVELOPMENT_MODEM_ENTITY =
        BLOCK_ENTITIES.register("development_modem", () -> BlockEntityType.Builder.of(
            DevelopmentPeripheralBlockEntity::new,
            DEVELOPMENT_MODEM.get()
        ).build(null));
    public static final RegistrySupplier<MenuType<DevelopmentPeripheralMenu>> DEVELOPMENT_MODEM_MENU = MENUS.register(
        "development_modem",
        () -> MenuRegistry.ofExtended(DevelopmentPeripheralMenu::new)
    );

    private CrideContent() {
    }

    public static void register() {
        BLOCKS.register();
        ITEMS.register();
        BLOCK_ENTITIES.register();
        MENUS.register();
    }
}
