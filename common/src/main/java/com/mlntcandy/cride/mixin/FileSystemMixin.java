package com.mlntcandy.cride.mixin;

import com.mlntcandy.cride.CrideFileSystems;
import dan200.computercraft.api.filesystem.Mount;
import dan200.computercraft.api.filesystem.WritableMount;
import dan200.computercraft.core.filesystem.FileSystem;
import dan200.computercraft.core.filesystem.FileSystemWrapper;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.nio.channels.SeekableByteChannel;
import java.nio.file.OpenOption;
import java.util.Set;

@Mixin(value = FileSystem.class, remap = false)
abstract class FileSystemMixin {
    @Inject(
        method = "mount(Ljava/lang/String;Ljava/lang/String;Ldan200/computercraft/api/filesystem/Mount;)V",
        at = @At("RETURN"),
        remap = false
    )
    private void cride$mountReadOnly(String label, String location, Mount mount, CallbackInfo callback) {
        CrideFileSystems.mount(self(), location, label, false);
    }

    @Inject(
        method = "mountWritable(Ljava/lang/String;Ljava/lang/String;Ldan200/computercraft/api/filesystem/WritableMount;)V",
        at = @At("RETURN"),
        remap = false
    )
    private void cride$mountWritable(String label, String location, WritableMount mount, CallbackInfo callback) {
        CrideFileSystems.mount(self(), location, label, true);
    }

    @Inject(method = "unmount", at = @At("RETURN"), remap = false)
    private void cride$unmount(String path, CallbackInfo callback) {
        CrideFileSystems.unmount(self(), path);
    }

    @Inject(method = "makeDir", at = @At("RETURN"), remap = false)
    private void cride$makeDirectory(String path, CallbackInfo callback) {
        CrideFileSystems.changed(self(), "mkdir", path);
    }

    @Inject(method = "delete", at = @At("RETURN"), remap = false)
    private void cride$delete(String path, CallbackInfo callback) {
        CrideFileSystems.changed(self(), "delete", path);
    }

    @Inject(method = "move", at = @At("RETURN"), remap = false)
    private void cride$move(String source, String destination, CallbackInfo callback) {
        CrideFileSystems.moved(self(), "move", source, destination);
    }

    @Inject(method = "copy", at = @At("RETURN"), remap = false)
    private void cride$copy(String source, String destination, CallbackInfo callback) {
        CrideFileSystems.moved(self(), "copy", source, destination);
    }

    @Inject(method = "openForWrite", at = @At("RETURN"), remap = false)
    private void cride$openForWrite(
        String path,
        Set<OpenOption> options,
        CallbackInfoReturnable<FileSystemWrapper<SeekableByteChannel>> callback
    ) {
        CrideFileSystems.trackWrite(self(), callback.getReturnValue(), path);
    }

    @Inject(method = "close", at = @At("TAIL"), remap = false)
    private void cride$close(CallbackInfo callback) {
        CrideFileSystems.unbind(self());
    }

    private FileSystem self() {
        return (FileSystem) (Object) this;
    }
}
