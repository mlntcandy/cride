package com.mlntcandy.cride;

import com.mojang.brigadier.Command;
import dev.architectury.event.events.common.CommandRegistrationEvent;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class Cride {
    public static final String MOD_ID = "cride";
    public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

    private Cride() {
    }

    public static void init() {
        CrideContent.register();
        CrideNetwork.init();

        CommandRegistrationEvent.EVENT.register((dispatcher, registry, selection) -> dispatcher.register(
            Commands.literal("cride")
                .executes(context -> {
                    var player = context.getSource().getPlayerOrException();
                    CrideNetwork.openEditor(player);
                    context.getSource().sendSuccess(() -> Component.literal("Opening the CRIDE editor in your browser."), false);
                    return Command.SINGLE_SUCCESS;
                })
                .then(Commands.literal("fs").requires(source -> source.hasPermission(2)).executes(context -> {
                    var bindings = CrideFileSystems.snapshot();
                    context.getSource().sendSuccess(
                        () -> Component.literal("CRIDE tracks " + bindings.size() + " active filesystem(s)."),
                        false
                    );
                    for (var binding : bindings) {
                        context.getSource().sendSuccess(() -> Component.literal(binding.describe()), false);
                    }
                    return Command.SINGLE_SUCCESS;
                }))
        ));

        LOGGER.info("CRIDE filesystem bridge initialized");
    }
}
