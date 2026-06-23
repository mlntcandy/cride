package com.mlntcandy.cride.mixin;

import com.mlntcandy.cride.CrideFileSystems;
import com.mlntcandy.cride.CrideLuaMachines;
import dan200.computercraft.core.computer.ComputerEnvironment;
import dan200.computercraft.core.filesystem.FileSystem;
import dan200.computercraft.core.lua.ILuaMachine;
import dan200.computercraft.shared.computer.core.ServerComputer;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(targets = "dan200.computercraft.core.computer.ComputerExecutor", remap = false)
abstract class ComputerExecutorMixin {
    @Shadow(remap = false)
    @Final
    private ComputerEnvironment computerEnvironment;

    @Inject(method = "createFileSystem", at = @At("RETURN"), remap = false)
    private void cride$bindFileSystem(CallbackInfoReturnable<FileSystem> callback) {
        var fileSystem = callback.getReturnValue();
        if (fileSystem != null && computerEnvironment instanceof ServerComputer computer) {
            CrideFileSystems.bind(computer, fileSystem);
        }
    }

    @Inject(method = "createLuaMachine", at = @At("RETURN"), remap = false)
    private void cride$bindLuaMachine(CallbackInfoReturnable<ILuaMachine> callback) {
        var machine = callback.getReturnValue();
        if (machine != null && computerEnvironment instanceof ServerComputer computer) {
            CrideLuaMachines.bind(computer, machine);
        }
    }
}
