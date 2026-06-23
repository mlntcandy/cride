package com.mlntcandy.cride;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.player.Inventory;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayList;

public final class DevelopmentPeripheralScreen extends AbstractContainerScreen<DevelopmentPeripheralMenu> {
    private EditBox nameField;
    private Button registrationButton;
    private boolean registered;
    private final ArrayList<String> registeredPlayers;
    private int playerScroll;

    private static final int LIST_TOP = 112;
    private static final int LIST_HEIGHT = 62;
    private static final int ROW_HEIGHT = 14;

    public DevelopmentPeripheralScreen(DevelopmentPeripheralMenu menu, Inventory inventory, Component title) {
        super(menu, inventory, title);
        imageWidth = 220;
        imageHeight = 190;
        registered = menu.initiallyRegistered();
        registeredPlayers = new ArrayList<>(menu.registeredPlayerNames());
    }

    @Override
    protected void init() {
        super.init();
        var left = (width - imageWidth) / 2;
        var top = (height - imageHeight) / 2;
        nameField = addRenderableWidget(new EditBox(font, left + 16, top + 34, imageWidth - 32, 20, Component.literal("Name")));
        nameField.setMaxLength(48);
        nameField.setValue(menu.initialName());
        registrationButton = addRenderableWidget(Button.builder(registrationLabel(), button -> {
            registered = !registered;
            button.setMessage(registrationLabel());
            updateLocalPlayerInList();
            save();
        }).bounds(left + 16, top + 67, imageWidth - 32, 20).build());
        setInitialFocus(nameField);
    }

    private void updateLocalPlayerInList() {
        var playerName = menu.localPlayerName();
        registeredPlayers.removeIf(name -> name.equalsIgnoreCase(playerName));
        if (registered) registeredPlayers.add(playerName);
        registeredPlayers.sort(String.CASE_INSENSITIVE_ORDER);
        playerScroll = Math.min(playerScroll, maxPlayerScroll());
    }

    private Component registrationLabel() {
        return Component.literal(registered ? "Unregister" : "Register");
    }

    private void save() {
        if (minecraft == null || minecraft.level == null || nameField == null) return;
        CrideNetwork.sendModemUpdate(
            minecraft.level.registryAccess(),
            menu.containerId,
            nameField.getValue(),
            registered
        );
    }

    @Override
    public void onClose() {
        save();
        super.onClose();
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (keyCode == GLFW.GLFW_KEY_ESCAPE) {
            onClose();
            return true;
        }
        if (nameField != null && nameField.isFocused() && nameField.keyPressed(keyCode, scanCode, modifiers)) {
            return true;
        }
        if (minecraft != null && minecraft.options.keyInventory.matches(keyCode, scanCode)) {
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
        var left = (width - imageWidth) / 2;
        var top = (height - imageHeight) / 2;
        if (mouseX >= left + 16 && mouseX < left + imageWidth - 16 &&
            mouseY >= top + LIST_TOP && mouseY < top + LIST_TOP + LIST_HEIGHT) {
            playerScroll = Math.max(0, Math.min(maxPlayerScroll(), playerScroll - (int) Math.signum(scrollY) * ROW_HEIGHT));
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, scrollX, scrollY);
    }

    private int maxPlayerScroll() {
        return Math.max(0, registeredPlayers.size() * ROW_HEIGHT - (LIST_HEIGHT - 4));
    }

    @Override
    protected void renderBg(GuiGraphics graphics, float partialTick, int mouseX, int mouseY) {
        var left = (width - imageWidth) / 2;
        var top = (height - imageHeight) / 2;
        graphics.fill(left, top, left + imageWidth, top + imageHeight, 0xff181a1d);
        graphics.renderOutline(left, top, imageWidth, imageHeight, 0xff5b6068);
        graphics.fill(left + 16, top + LIST_TOP, left + imageWidth - 16, top + LIST_TOP + LIST_HEIGHT, 0xff111315);
        graphics.renderOutline(left + 16, top + LIST_TOP, imageWidth - 32, LIST_HEIGHT, 0xff343a42);
        var maxScroll = maxPlayerScroll();
        if (maxScroll > 0) {
            var trackHeight = LIST_HEIGHT - 4;
            var thumbHeight = Math.max(12, trackHeight * trackHeight / (registeredPlayers.size() * ROW_HEIGHT));
            var thumbTop = top + LIST_TOP + 2 + (trackHeight - thumbHeight) * playerScroll / maxScroll;
            graphics.fill(left + imageWidth - 21, thumbTop, left + imageWidth - 18, thumbTop + thumbHeight, 0xff737b85);
        }
    }

    @Override
    protected void renderLabels(GuiGraphics graphics, int mouseX, int mouseY) {
        graphics.drawString(font, "Development Modem", 16, 12, 0xffe6e8eb, false);
        graphics.drawString(font, "Name", 16, 25, 0xffa8adb5, false);
        graphics.drawString(font, "Registered players", 16, 99, 0xffa8adb5, false);
        var left = (width - imageWidth) / 2;
        var top = (height - imageHeight) / 2;
        graphics.enableScissor(left + 17, top + LIST_TOP + 2, left + imageWidth - 18, top + LIST_TOP + LIST_HEIGHT - 2);
        if (registeredPlayers.isEmpty()) {
            graphics.drawString(font, "No registered players", 21, LIST_TOP + 8, 0xff707983, false);
        } else {
            for (var index = 0; index < registeredPlayers.size(); index++) {
                var y = LIST_TOP + 4 + index * ROW_HEIGHT - playerScroll;
                graphics.drawString(font, registeredPlayers.get(index), 21, y, 0xffd8dde3, false);
            }
        }
        graphics.disableScissor();
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
        renderBackground(graphics, mouseX, mouseY, partialTick);
        super.render(graphics, mouseX, mouseY, partialTick);
        renderTooltip(graphics, mouseX, mouseY);
    }
}
