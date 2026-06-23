package com.mlntcandy.cride.mixin;

import com.mlntcandy.cride.CrideFileSystems;
import dan200.computercraft.core.filesystem.FileSystemWrapper;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = FileSystemWrapper.class, remap = false)
abstract class FileSystemWrapperMixin {
    @Inject(method = "close", at = @At("TAIL"), remap = false)
    private void cride$writeClosed(CallbackInfo callback) {
        CrideFileSystems.writeClosed((FileSystemWrapper<?>) (Object) this);
    }
}
