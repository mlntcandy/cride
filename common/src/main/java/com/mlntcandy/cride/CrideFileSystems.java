package com.mlntcandy.cride;

import dan200.computercraft.core.filesystem.FileSystem;
import dan200.computercraft.core.filesystem.FileSystemWrapper;
import dan200.computercraft.shared.computer.core.ServerComputer;
import dan200.computercraft.shared.computer.core.ComputerFamily;
import dan200.computercraft.shared.computer.core.ServerContext;
import dan200.computercraft.shared.pocket.core.PocketServerComputer;
import dan200.computercraft.shared.turtle.blocks.TurtleBlockEntity;
import net.minecraft.core.BlockPos;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.level.Level;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import net.minecraft.server.MinecraftServer;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

public final class CrideFileSystems {
    private static final Map<FileSystem, Binding> BY_FILE_SYSTEM = new ConcurrentHashMap<>();
    private static final Map<ComputerRef, Binding> BY_COMPUTER = new ConcurrentHashMap<>();
    private static final Map<ComputerRef, AtomicLong> GENERATIONS = new ConcurrentHashMap<>();
    private static final Map<FileSystemWrapper<?>, PendingWrite> PENDING_WRITES = new ConcurrentHashMap<>();

    private CrideFileSystems() {
    }

    public static void bind(ServerComputer computer, FileSystem fileSystem) {
        var registry = ServerContext.get(computer.getLevel().getServer()).registry();
        var ref = new ComputerRef(registry.getSessionID(), computer.getInstanceUUID());
        var generation = GENERATIONS.computeIfAbsent(ref, ignored -> new AtomicLong()).incrementAndGet();
        var binding = new Binding(
            ref,
            computer.getID(),
            computer.getFamily() == ComputerFamily.ADVANCED,
            computer.getLevel().dimension(),
            computer.getPosition().immutable(),
            computer,
            fileSystem,
            generation
        );

        // createFileSystem has already installed these two mounts when it returns.
        binding.mount("", "hdd", true);
        binding.mount("rom", "rom", false);

        var previous = BY_COMPUTER.put(ref, binding);
        if (previous != null) BY_FILE_SYSTEM.remove(previous.fileSystem(), previous);
        BY_FILE_SYSTEM.put(fileSystem, binding);

        Cride.LOGGER.info("Bound {}", binding.describe());
    }

    public static void unbind(FileSystem fileSystem) {
        var binding = BY_FILE_SYSTEM.remove(fileSystem);
        if (binding == null) return;
        BY_COMPUTER.remove(binding.ref(), binding);
        PENDING_WRITES.entrySet().removeIf(entry -> entry.getValue().binding() == binding);
        Cride.LOGGER.info("Unbound CC computer {} generation {}", binding.computerId(), binding.generation());
    }

    public static void mount(FileSystem fileSystem, String location, String label, boolean writable) {
        var binding = BY_FILE_SYSTEM.get(fileSystem);
        if (binding == null) return;
        binding.mount(normalize(location), label, writable);
        binding.changed("mount", normalize(location));
    }

    public static void unmount(FileSystem fileSystem, String location) {
        var binding = BY_FILE_SYSTEM.get(fileSystem);
        if (binding == null) return;
        var normalized = normalize(location);
        binding.mounts().remove(normalized);
        binding.changed("unmount", normalized);
    }

    public static void changed(FileSystem fileSystem, String operation, String path) {
        var binding = BY_FILE_SYSTEM.get(fileSystem);
        if (binding != null) binding.changed(operation, normalize(path));
    }

    public static void moved(FileSystem fileSystem, String operation, String source, String destination) {
        var binding = BY_FILE_SYSTEM.get(fileSystem);
        if (binding != null) {
            binding.changed(operation, normalize(source) + " -> " + normalize(destination));
        }
    }

    public static void trackWrite(FileSystem fileSystem, FileSystemWrapper<?> handle, String path) {
        var binding = BY_FILE_SYSTEM.get(fileSystem);
        if (binding != null && handle != null) PENDING_WRITES.put(handle, new PendingWrite(binding, normalize(path)));
    }

    public static void writeClosed(FileSystemWrapper<?> handle) {
        var write = PENDING_WRITES.remove(handle);
        if (write != null) write.binding().changed("write", write.path());
    }

    public static Collection<Binding> snapshot() {
        return new ArrayList<>(BY_COMPUTER.values());
    }

    public static Binding find(ServerComputer computer) {
        var server = computer.getLevel().getServer();
        var session = ServerContext.get(server).registry().getSessionID();
        return BY_COMPUTER.get(new ComputerRef(session, computer.getInstanceUUID()));
    }

    public static Binding findByComputerId(MinecraftServer server, int computerId) {
        var session = ServerContext.get(server).registry().getSessionID();
        for (var binding : BY_COMPUTER.values()) {
            if (binding.ref().serverSession() == session && binding.computerId() == computerId) return binding;
        }
        return null;
    }

    private static String normalize(String path) {
        return FileSystem.sanitizePath(path, false);
    }

    private static DeviceKind deviceKind(ServerComputer computer) {
        if (computer instanceof PocketServerComputer) return DeviceKind.POCKET;
        if (computer.getLevel().getBlockEntity(computer.getPosition()) instanceof TurtleBlockEntity) {
            return DeviceKind.TURTLE;
        }
        return DeviceKind.COMPUTER;
    }

    public enum DeviceKind {
        COMPUTER("computer", "Computer"),
        POCKET("pocket", "Pocket Computer"),
        TURTLE("turtle", "Turtle");

        private final String serializedName;
        private final String displayName;

        DeviceKind(String serializedName, String displayName) {
            this.serializedName = serializedName;
            this.displayName = displayName;
        }

        public String serializedName() {
            return serializedName;
        }

        public String displayName() {
            return displayName;
        }
    }

    public record ComputerRef(int serverSession, UUID instanceId) {
    }

    public record MountInfo(String label, boolean writable) {
    }

    private record PendingWrite(Binding binding, String path) {
    }

    public static final class Binding {
        private final ComputerRef ref;
        private final int computerId;
        private final boolean advanced;
        private final ResourceKey<Level> dimension;
        private final BlockPos position;
        private final ServerComputer computer;
        private final FileSystem fileSystem;
        private final long generation;
        private final AtomicLong revision = new AtomicLong();
        private final Map<String, MountInfo> mounts = new ConcurrentHashMap<>();

        private Binding(
            ComputerRef ref,
            int computerId,
            boolean advanced,
            ResourceKey<Level> dimension,
            BlockPos position,
            ServerComputer computer,
            FileSystem fileSystem,
            long generation
        ) {
            this.ref = ref;
            this.computerId = computerId;
            this.advanced = advanced;
            this.dimension = dimension;
            this.position = position;
            this.computer = computer;
            this.fileSystem = fileSystem;
            this.generation = generation;
        }

        public void mount(String location, String mountLabel, boolean writable) {
            mounts.put(location, new MountInfo(mountLabel, writable));
        }

        public void changed(String operation, String path) {
            var nextRevision = revision.incrementAndGet();
            CrideNetwork.publishFilesystemChanged(this, nextRevision, operation, path);
            Cride.LOGGER.info(
                "CC computer {} fs generation {} revision {}: {} {}",
                computerId, generation, nextRevision, operation, path.isEmpty() ? "/" : "/" + path
            );
        }

        public String describe() {
            var displayLabel = computer.getLabel() == null ? "unlabelled" : computer.getLabel();
            return "computer=" + computerId
                + " (" + displayLabel + ")"
                + " instance=" + ref.instanceId()
                + " generation=" + generation
                + " revision=" + revision.get()
                + " at=" + dimension.location() + ":" + position.toShortString()
                + " mounts=" + mounts;
        }

        public ComputerRef ref() {
            return ref;
        }

        public int computerId() {
            return computerId;
        }

        public FileSystem fileSystem() {
            return fileSystem;
        }

        public ServerComputer computer() {
            return computer;
        }

        public String label() {
            return computer.getLabel();
        }

        public String displayLabel() {
            var label = computer.getLabel();
            if (label != null) return label;
            return (advanced ? "Advanced " : "") + deviceKind().displayName() + " " + computerId;
        }

        public DeviceKind deviceKind() {
            return CrideFileSystems.deviceKind(computer);
        }

        public boolean advanced() {
            return advanced;
        }

        public UUID instanceId() {
            return ref.instanceId();
        }

        public long generation() {
            return generation;
        }

        public long revision() {
            return revision.get();
        }

        public Map<String, MountInfo> mounts() {
            return mounts;
        }

        public boolean isWritable(String path) {
            var normalized = normalize(path);
            MountInfo matchingMount = null;
            var matchingLength = -1;
            for (var entry : mounts.entrySet()) {
                var location = entry.getKey();
                if ((location.isEmpty() || normalized.equals(location) || normalized.startsWith(location + "/"))
                    && location.length() > matchingLength) {
                    matchingMount = entry.getValue();
                    matchingLength = location.length();
                }
            }
            return matchingMount == null || matchingMount.writable();
        }

        public boolean isMount(String path) {
            return mounts.containsKey(normalize(path));
        }
    }
}
