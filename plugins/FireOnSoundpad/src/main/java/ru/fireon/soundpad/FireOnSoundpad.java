package ru.fireon.soundpad;

import de.maxhenkel.voicechat.api.BukkitVoicechatService;
import de.maxhenkel.voicechat.api.VoicechatApi;
import de.maxhenkel.voicechat.api.VoicechatPlugin;
import de.maxhenkel.voicechat.api.VoicechatServerApi;
import de.maxhenkel.voicechat.api.VolumeCategory;
import de.maxhenkel.voicechat.api.audiochannel.AudioPlayer;
import de.maxhenkel.voicechat.api.audiochannel.LocationalAudioChannel;
import de.maxhenkel.voicechat.api.events.EventRegistration;
import de.maxhenkel.voicechat.api.events.VoicechatServerStartedEvent;
import javazoom.spi.mpeg.sampled.file.MpegAudioFileReader;
import javazoom.spi.mpeg.sampled.convert.MpegFormatConversionProvider;
import org.bukkit.Bukkit;
import org.bukkit.ChatColor;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.configuration.file.FileConfiguration;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;

import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioInputStream;
import javax.sound.sampled.AudioSystem;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.logging.Level;

public final class FireOnSoundpad extends JavaPlugin implements Listener, CommandExecutor, TabCompleter {
    private static final String PREFIX = ChatColor.DARK_GRAY + "[" + ChatColor.GOLD + "FIREON" + ChatColor.DARK_GRAY + "] " + ChatColor.GRAY;
    private static final int[] TRACK_SLOTS = {10,11,12,13,14,15,16,19,20,21,22,23,24,25,28,29,30,31,32,33,34,37,38,39,40,41,42,43};
    private static final AudioFormat OUTPUT_FORMAT = new AudioFormat(AudioFormat.Encoding.PCM_SIGNED, 48000F, 16, 1, 2, 48000F, false);

    private final List<Track> tracks = new ArrayList<>();
    private FileConfiguration favoritesConfig;
    private File favoritesFile;
    private static final int FAVORITE_LIMIT = 21;
    private static final int[] FAVORITE_SLOTS = {10,11,12,13,14,15,16,19,20,21,22,23,24,25,28,29,30,31,32,33,34};
    private final Map<UUID, String> searches = new ConcurrentHashMap<>();
    private final ExecutorService audioExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "FireOnSoundpad-Audio"); t.setDaemon(true); return t;
    });
    private final java.util.concurrent.atomic.AtomicLong playbackGeneration = new java.util.concurrent.atomic.AtomicLong();
    private VoicechatServerApi voiceApi;
    private AudioPlayer audioPlayer;
    private LocationalAudioChannel channel;
    private AudioInputStream decodedStream;
    private UUID djId;
    private Track playing;
    private volatile boolean paused;
    private volatile boolean stopped = true;
    private volatile float volume;
    private BukkitTask followTask;

    @Override public void onEnable() {
        saveDefaultConfig();
        favoritesFile = new File(getDataFolder(), "favorites.yml");
        if (!getDataFolder().exists()) getDataFolder().mkdirs();
        favoritesConfig = YamlConfiguration.loadConfiguration(favoritesFile);
        volume = (float) getConfig().getDouble("volume", 0.85);
        refreshLibrary();
        getServer().getPluginManager().registerEvents(this, this);
        if (getCommand("soundpad") != null) {
            getCommand("soundpad").setExecutor(this);
            getCommand("soundpad").setTabCompleter(this);
        }
        BukkitVoicechatService service = getServer().getServicesManager().load(BukkitVoicechatService.class);
        if (service == null) {
            getLogger().severe("Simple Voice Chat API was not found. Install/enable the Paper server plugin for Simple Voice Chat, then restart.");
        } else {
            service.registerPlugin(new SoundpadVoicePlugin());
        }
        long refreshTicks = Math.max(10, getConfig().getLong("library-refresh-seconds", 30)) * 20L;
        Bukkit.getScheduler().runTaskTimer(this, this::refreshLibrary, refreshTicks, refreshTicks);
        getLogger().info("FireOn Soundpad enabled. Tracks found: " + tracks.size());
    }

    @Override public void onDisable() {
        stopPlayback();
        if (followTask != null) followTask.cancel();
        audioExecutor.shutdownNow();
    }

    private Path musicDirectory() {
        var customDiscs = getServer().getPluginManager().getPlugin("CustomDiscs");
        if (customDiscs != null) return customDiscs.getDataFolder().toPath().resolve("musicdata");
        return getDataFolder().toPath().getParent().resolve("CustomDiscs").resolve("musicdata");
    }

    private synchronized void refreshLibrary() {
        Path root = musicDirectory();
        try {
            Files.createDirectories(root);
            List<Track> found = new ArrayList<>();
            try (var paths = Files.walk(root)) {
                paths.filter(Files::isRegularFile)
                    .filter(p -> {
                        String n = p.getFileName().toString().toLowerCase(Locale.ROOT);
                        return n.endsWith(".mp3") || n.endsWith(".wav") || n.endsWith(".flac");
                    })
                    .forEach(p -> found.add(new Track(p, root.relativize(p).toString().replace('\\', '/'))));
            }
            found.sort(Comparator.comparing(t -> t.fileName.toLowerCase(Locale.ROOT)));
            tracks.clear(); tracks.addAll(found);
        } catch (IOException e) {
            getLogger().log(Level.WARNING, "Could not read CustomDiscs musicdata folder: " + root, e);
        }
    }

    @Override public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player player)) { sender.sendMessage("This command can only be used in-game."); return true; }
        if (!player.hasPermission("fireonsoundpad.use")) { player.sendMessage(PREFIX + ChatColor.RED + "У тебя нет доступа к Soundpad."); return true; }
        if (args.length > 0 && args[0].equalsIgnoreCase("search")) {
            searches.put(player.getUniqueId(), String.join(" ", java.util.Arrays.copyOfRange(args, 1, args.length)).trim());
            openMenu(player, 0, true); return true;
        }
        if (args.length > 0 && args[0].equalsIgnoreCase("pin")) {
            if (!player.hasPermission("fireonsoundpad.admin")) { player.sendMessage(PREFIX + ChatColor.RED + "Недостаточно прав."); return true; }
            if (args.length < 3) { player.sendMessage(PREFIX + "Использование: /soundpad pin <1-9> <имя-файла>"); return true; }
            int slot;
            try { slot = Integer.parseInt(args[1]); } catch (NumberFormatException ex) { player.sendMessage(PREFIX + ChatColor.RED + "Слот должен быть от 1 до 9."); return true; }
            if (slot < 1 || slot > 9) { player.sendMessage(PREFIX + ChatColor.RED + "Слот должен быть от 1 до 9."); return true; }
            String wanted = String.join(" ", java.util.Arrays.copyOfRange(args, 2, args.length));
            Track match = tracks.stream().filter(t -> t.fileName.equalsIgnoreCase(wanted) || t.path.getFileName().toString().equalsIgnoreCase(wanted)).findFirst().orElse(null);
            if (match == null) { player.sendMessage(PREFIX + ChatColor.RED + "Файл не найден в библиотеке CustomDiscs."); return true; }
            getConfig().set("quick-slots." + slot, match.fileName); saveConfig();
            player.sendMessage(PREFIX + ChatColor.GREEN + "Слот " + slot + " назначен: " + match.displayName()); return true;
        }
        if (args.length > 0 && args[0].equalsIgnoreCase("unpin")) {
            if (!player.hasPermission("fireonsoundpad.admin")) { player.sendMessage(PREFIX + ChatColor.RED + "Недостаточно прав."); return true; }
            if (args.length < 2) { player.sendMessage(PREFIX + "Использование: /soundpad unpin <1-9>"); return true; }
            getConfig().set("quick-slots." + args[1], null); saveConfig(); player.sendMessage(PREFIX + ChatColor.GREEN + "Быстрый слот очищен."); return true;
        }
        if (args.length > 0 && args[0].equalsIgnoreCase("reload")) {
            if (!player.hasPermission("fireonsoundpad.admin")) { player.sendMessage(PREFIX + ChatColor.RED + "Недостаточно прав."); return true; }
            reloadConfig(); refreshLibrary(); player.sendMessage(PREFIX + ChatColor.GREEN + "Библиотека обновлена: " + tracks.size() + " треков."); return true;
        }
        searches.remove(player.getUniqueId()); openMenu(player, 0); return true;
    }

    @Override public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        if (args.length == 1) return List.of("search", "pin", "unpin", "reload").stream().filter(s -> s.startsWith(args[0].toLowerCase(Locale.ROOT))).toList();
        if (args.length == 2 && args[0].equalsIgnoreCase("pin")) return List.of("1","2","3","4","5","6","7","8","9");
        if (args.length == 2 && args[0].equalsIgnoreCase("unpin")) return List.of("1","2","3","4","5","6","7","8","9");
        return List.of();
    }

    private void openMenu(Player player, int page) {
        openMenu(player, page, false);
    }

    private void openMenu(Player player, int page, boolean allTracks) {
        List<Track> visible = allTracks ? filteredTracks(player) : favoriteTracks(player);
        int pageSize = allTracks ? TRACK_SLOTS.length : FAVORITE_SLOTS.length;
        int pages = Math.max(1, (visible.size() + pageSize - 1) / pageSize);
        int safePage = Math.max(0, Math.min(page, pages - 1));
        SoundpadHolder holder = new SoundpadHolder(safePage, allTracks);
        String title = allTracks
                ? ChatColor.DARK_GRAY + "FIREON " + ChatColor.GOLD + "Все треки" + ChatColor.DARK_GRAY + " • " + (safePage + 1) + "/" + pages
                : ChatColor.DARK_GRAY + "FIREON " + ChatColor.GOLD + "Избранное";
        Inventory inv = Bukkit.createInventory(holder, 54, title);
        holder.inventory = inv;
        ItemStack filler = item(Material.BLACK_STAINED_GLASS_PANE, " ", null);
        for (int i = 0; i < 54; i++) inv.setItem(i, filler);

        int[] slots = allTracks ? TRACK_SLOTS : FAVORITE_SLOTS;
        for (int i = 0; i < slots.length; i++) {
            int index = safePage * pageSize + i;
            if (index >= visible.size()) break;
            inv.setItem(slots[i], trackItem(visible.get(index), false));
        }
        if (!allTracks && visible.isEmpty()) {
            inv.setItem(22, item(Material.BOOK, ChatColor.YELLOW + "Пока нет избранных треков",
                    "Открой «Все треки» и зажми Shift",
                    "при клике по нужной пластинке."));
        }

        inv.setItem(45, item(Material.SPYGLASS, ChatColor.GREEN + "Обновить библиотеку", "Перечитать CustomDiscs/musicdata"));
        inv.setItem(47, item(Material.MAP, ChatColor.AQUA + "Поиск", "/soundpad search <текст>"));
        inv.setItem(49, item(Material.BARRIER, ChatColor.RED + "STOP", "Остановить воспроизведение"));
        inv.setItem(50, item(paused ? Material.LIME_DYE : Material.YELLOW_DYE, paused ? ChatColor.GREEN + "Продолжить" : ChatColor.YELLOW + "Пауза", null));
        inv.setItem(51, item(Material.PAPER, ChatColor.GOLD + "Сейчас играет", playing == null ? "Ничего" : playing.displayName()));
        if (allTracks) {
            inv.setItem(46, item(Material.NETHER_STAR, ChatColor.GOLD + "В избранное", "Вернуться к 21 избранному треку"));
            inv.setItem(52, item(Material.NOTE_BLOCK, ChatColor.GOLD + "Библиотека", "Треков: " + tracks.size(),
                    "Shift + клик по пластинке — добавить в избранное"));
            inv.setItem(53, item(Material.ARROW, ChatColor.YELLOW + "Следующая страница", null));
            inv.setItem(48, item(Material.ARROW, ChatColor.YELLOW + "Предыдущая страница", null));
        } else {
            inv.setItem(46, item(Material.NOTE_BLOCK, ChatColor.GOLD + "Все треки", "Открыть полную библиотеку"));
            inv.setItem(52, item(Material.NETHER_STAR, ChatColor.GOLD + "Избранное: " + visible.size() + "/" + FAVORITE_LIMIT,
                    "Shift + клик по треку — убрать из избранного"));
            inv.setItem(53, item(Material.BOOK, ChatColor.GRAY + "Как пользоваться",
                    "Открой «Все треки»",
                    "Shift + клик — добавить в избранное"));
        }
        player.openInventory(inv);
    }

    private List<Track> favoriteTracks(Player player) {
        List<String> names = favoritesConfig.getStringList("players." + player.getUniqueId());
        List<Track> result = new ArrayList<>();
        for (String name : names) {
            Track track = findTrack(name);
            if (track != null) result.add(track);
        }
        return result;
    }

    private boolean toggleFavorite(Player player, Track track) {
        String key = "players." + player.getUniqueId();
        List<String> names = new ArrayList<>(favoritesConfig.getStringList(key));
        String existing = names.stream().filter(n -> n.equalsIgnoreCase(track.fileName)).findFirst().orElse(null);
        if (existing != null) {
            names.remove(existing);
            favoritesConfig.set(key, names);
            saveFavorites();
            player.sendMessage(PREFIX + ChatColor.YELLOW + "Убрано из избранного: " + track.displayName());
            return false;
        }
        if (names.size() >= FAVORITE_LIMIT) {
            player.sendMessage(PREFIX + ChatColor.RED + "В избранном уже 21 трек. Сначала убери один из них.");
            return false;
        }
        names.add(track.fileName);
        favoritesConfig.set(key, names);
        saveFavorites();
        player.sendMessage(PREFIX + ChatColor.GREEN + "Добавлено в избранное: " + track.displayName());
        return true;
    }

    private void saveFavorites() {
        try {
            favoritesConfig.save(favoritesFile);
        } catch (IOException e) {
            getLogger().log(Level.SEVERE, "Could not save player favorites", e);
        }
    }

    private List<Track> filteredTracks(Player player) {
        String q = searches.getOrDefault(player.getUniqueId(), "").toLowerCase(Locale.ROOT);
        synchronized (this) { return tracks.stream().filter(t -> q.isBlank() || t.fileName.toLowerCase(Locale.ROOT).contains(q) || t.displayName().toLowerCase(Locale.ROOT).contains(q)).toList(); }
    }

    private Track findTrack(String file) {
        if (file == null) return null;
        synchronized (this) { return tracks.stream().filter(t -> t.fileName.equalsIgnoreCase(file)).findFirst().orElse(null); }
    }

    private ItemStack trackItem(Track track, boolean quick) {
        Material mat = playing != null && playing.path.equals(track.path) ? Material.LIME_CONCRETE : (quick ? Material.GOLD_BLOCK : Material.MUSIC_DISC_13);
        return item(mat, (playing != null && playing.path.equals(track.path) ? ChatColor.GREEN + "▶ " : ChatColor.WHITE) + track.displayName(), "Файл: " + track.fileName, "Нажми, чтобы запустить", quick ? "Быстрый запуск" : "Библиотека");
    }

    private ItemStack item(Material material, String name, String... lore) {
        ItemStack stack = new ItemStack(material); ItemMeta meta = stack.getItemMeta(); meta.setDisplayName(name);
        if (lore != null) meta.setLore(java.util.Arrays.stream(lore).filter(s -> s != null).map(s -> ChatColor.GRAY + s).toList());
        stack.setItemMeta(meta); return stack;
    }

    @EventHandler public void onInventoryClick(InventoryClickEvent event) {
        if (!(event.getView().getTopInventory().getHolder() instanceof SoundpadHolder holder)) return;
        event.setCancelled(true);
        if (!(event.getWhoClicked() instanceof Player player) || event.getClickedInventory() == null || event.getClickedInventory() != event.getView().getTopInventory()) return;
        int slot = event.getSlot();

        if (slot == 45) {
            refreshLibrary();
            openMenu(player, holder.page, holder.allTracks);
            return;
        }
        if (slot == 46) {
            openMenu(player, 0, !holder.allTracks);
            return;
        }
        if (slot == 47) {
            player.closeInventory();
            player.sendMessage(PREFIX + "Поиск: /soundpad search <текст>. Сброс: /soundpad");
            return;
        }
        if (holder.allTracks && slot == 48) { openMenu(player, holder.page - 1, true); return; }
        if (holder.allTracks && slot == 53) { openMenu(player, holder.page + 1, true); return; }
        if (slot == 49) {
            if (canControl(player)) { stopPlayback(); player.sendMessage(PREFIX + ChatColor.RED + "Воспроизведение остановлено."); }
            else noDj(player);
            openMenu(player, holder.page, holder.allTracks);
            return;
        }
        if (slot == 50) {
            if (canControl(player)) { paused = !paused; player.sendMessage(PREFIX + (paused ? "Пауза." : "Продолжено.")); }
            else noDj(player);
            openMenu(player, holder.page, holder.allTracks);
            return;
        }
        if (slot == 51) {
            if (playing != null) player.sendMessage(PREFIX + "Сейчас играет: " + playing.displayName());
            else player.sendMessage(PREFIX + "Сейчас ничего не играет.");
            return;
        }

        int index = java.util.Arrays.binarySearch(holder.allTracks ? TRACK_SLOTS : FAVORITE_SLOTS, slot);
        if (index >= 0) {
            List<Track> visible = holder.allTracks ? filteredTracks(player) : favoriteTracks(player);
            int actual = holder.page * (holder.allTracks ? TRACK_SLOTS.length : FAVORITE_SLOTS.length) + index;
            if (actual < visible.size()) {
                Track selected = visible.get(actual);
                if (event.isShiftClick()) {
                    toggleFavorite(player, selected);
                } else if (canControl(player)) {
                    play(player, selected);
                } else {
                    noDj(player);
                }
            }
        }
        openMenu(player, holder.page, holder.allTracks);
    }

    private boolean canControl(Player p) { return p.hasPermission("fireonsoundpad.dj"); }
    private void noDj(Player p) { p.sendMessage(PREFIX + ChatColor.RED + "Только ведущие с правом fireonsoundpad.dj могут управлять музыкой."); }

    private void play(Player dj, Track track) {
        if (!canControl(dj)) { noDj(dj); return; }
        if (voiceApi == null) { dj.sendMessage(PREFIX + ChatColor.RED + "Simple Voice Chat ещё не подключился."); return; }
        stopPlayback();
        final long session = playbackGeneration.get();
        Location start = dj.getLocation().clone();
        final LocationalAudioChannel newChannel = voiceApi.createLocationalAudioChannel(UUID.randomUUID(), voiceApi.fromServerLevel(dj.getWorld()), voiceApi.createPosition(start.getX(), start.getY(), start.getZ()));
        if (newChannel == null) { dj.sendMessage(PREFIX + ChatColor.RED + "Не удалось создать аудиоканал. Проверь Simple Voice Chat."); return; }
        newChannel.setDistance((float) getConfig().getDouble("range", 48.0));
        newChannel.setCategory("fireon_soundpad");
        channel = newChannel; djId = dj.getUniqueId(); playing = track; paused = false; stopped = false;
        final AudioInputStream[] streamRef = new AudioInputStream[1];
        audioExecutor.execute(() -> {
            try {
                AudioInputStream source = new MpegAudioFileReader().getAudioInputStream(track.path.toFile());
                AudioFormat mpegFormat = source.getFormat();
                float sourceRate = mpegFormat.getSampleRate();
                int sourceChannels = mpegFormat.getChannels();
                if (!Float.isFinite(sourceRate) || sourceRate <= 0 || sourceChannels < 1) {
                    throw new IOException("Unsupported MP3 audio format: " + mpegFormat);
                }
                AudioFormat decodeFormat = new AudioFormat(AudioFormat.Encoding.PCM_SIGNED,
                        sourceRate, 16, sourceChannels, sourceChannels * 2, sourceRate, false);
                AudioInputStream decodedPcm = new MpegFormatConversionProvider().getAudioInputStream(decodeFormat, source);
                AudioInputStream pcm = new AudioInputStream(
                        new PcmResamplingInputStream(decodedPcm, sourceRate, sourceChannels),
                        OUTPUT_FORMAT, AudioSystem.NOT_SPECIFIED);
                streamRef[0] = pcm;
                if (playbackGeneration.get() != session || stopped) { closeStream(pcm); return; }
                decodedStream = pcm;
                AudioPlayer created = voiceApi.createAudioPlayer(newChannel, voiceApi.createEncoder(), () -> {
                    if (playbackGeneration.get() != session) return null;
                    return nextFrame(streamRef[0]);
                });
                audioPlayer = created;
                created.setOnStopped(() -> closeStream(streamRef[0]));
                if (playbackGeneration.get() == session && !stopped) created.startPlaying();
                else created.stopPlaying();
            } catch (Exception e) {
                getLogger().log(Level.WARNING, "Unable to play track " + track.fileName, e);
                if (playbackGeneration.get() == session) {
                    Bukkit.getScheduler().runTask(this, () -> dj.sendMessage(PREFIX + ChatColor.RED + "Не удалось открыть аудиофайл: " + track.fileName));
                    stopPlayback();
                }
            }
        });
        if (followTask != null) followTask.cancel();
        followTask = Bukkit.getScheduler().runTaskTimer(this, () -> {
            if (stopped || playbackGeneration.get() != session || channel != newChannel) return;
            Player currentDj = Bukkit.getPlayer(djId);
            if (currentDj == null || !currentDj.isOnline()) { stopPlayback(); return; }
            if (getConfig().getBoolean("follow-dj", true)) {
                Location l = currentDj.getLocation();
                newChannel.updateLocation(voiceApi.createPosition(l.getX(), l.getY(), l.getZ()));
            }
        }, 1L, 2L);
        dj.sendMessage(PREFIX + ChatColor.GREEN + "▶ Запущено: " + ChatColor.WHITE + track.displayName());
    }

    private short[] nextFrame(AudioInputStream stream) {
        if (stopped || stream == null) return null;
        if (paused) return new short[960];
        byte[] bytes = new byte[1920]; int offset = 0;
        try {
            while (offset < bytes.length) { int n = stream.read(bytes, offset, bytes.length - offset); if (n < 0) break; if (n == 0) continue; offset += n; }
        } catch (IOException e) { getLogger().log(Level.WARNING, "Audio stream read failed", e); return null; }
        if (offset == 0) return null;
        short[] samples = new short[960];
        for (int i = 0; i < offset / 2; i++) {
            short sample = (short) ((bytes[i * 2] & 0xff) | (bytes[i * 2 + 1] << 8));
            samples[i] = (short) Math.max(Short.MIN_VALUE, Math.min(Short.MAX_VALUE, Math.round(sample * volume)));
        }
        return samples;
    }

    /**
     * Converts decoded signed 16-bit little-endian PCM to 48 kHz mono.
     * MP3SPI decodes first; this class performs channel mixing and linear resampling.
     */
    private static final class PcmResamplingInputStream extends InputStream {
        private final AudioInputStream source;
        private final double sourceRate;
        private final int channels;
        private final byte[] frameBytes;
        private long sourceIndex;
        private long outputIndex;
        private short first;
        private short second;
        private boolean hasFirst;
        private boolean hasSecond;
        private boolean lowByteNext = true;
        private short pendingSample;

        private PcmResamplingInputStream(AudioInputStream source, double sourceRate, int channels) throws IOException {
            this.source = source;
            this.sourceRate = sourceRate;
            this.channels = channels;
            this.frameBytes = new byte[channels * 2];
            hasFirst = readMonoFrame();
            if (hasFirst) first = pendingSample;
            hasSecond = hasFirst && readMonoFrame();
            if (hasSecond) second = pendingSample;
        }

        private boolean readMonoFrame() throws IOException {
            int offset = 0;
            while (offset < frameBytes.length) {
                int count = source.read(frameBytes, offset, frameBytes.length - offset);
                if (count < 0) {
                    if (offset == 0) return false;
                    throw new IOException("Incomplete PCM audio frame");
                }
                if (count == 0) continue;
                offset += count;
            }
            long sum = 0;
            for (int channel = 0; channel < channels; channel++) {
                int p = channel * 2;
                sum += (short) ((frameBytes[p] & 0xff) | (frameBytes[p + 1] << 8));
            }
            pendingSample = (short) (sum / channels);
            return true;
        }

        private int nextOutputSample() throws IOException {
            if (!hasFirst) return Integer.MIN_VALUE;
            double position = outputIndex * sourceRate / 48000.0;
            long wanted = (long) position;
            while (sourceIndex < wanted && hasSecond) {
                first = second;
                sourceIndex++;
                hasSecond = readMonoFrame();
                if (hasSecond) second = pendingSample;
            }
            if (sourceIndex < wanted) return Integer.MIN_VALUE;
            double fraction = position - sourceIndex;
            short next = hasSecond ? second : first;
            long interpolated = Math.round(first + (next - first) * fraction);
            outputIndex++;
            return (int) Math.max(Short.MIN_VALUE, Math.min(Short.MAX_VALUE, interpolated));
        }

        @Override public int read() throws IOException {
            if (lowByteNext) {
                int sample = nextOutputSample();
                if (sample == Integer.MIN_VALUE) return -1;
                pendingSample = (short) sample;
                lowByteNext = false;
                return pendingSample & 0xff;
            }
            lowByteNext = true;
            return (pendingSample >>> 8) & 0xff;
        }

        @Override public int read(byte[] buffer, int offset, int length) throws IOException {
            if (buffer == null) throw new NullPointerException("buffer");
            if (offset < 0 || length < 0 || length > buffer.length - offset) throw new IndexOutOfBoundsException();
            if (length == 0) return 0;
            int written = 0;
            while (written < length) {
                int value = read();
                if (value < 0) break;
                buffer[offset + written++] = (byte) value;
            }
            return written == 0 ? -1 : written;
        }

        @Override public void close() throws IOException { source.close(); }
    }

    private void closeStream(AudioInputStream stream) { if (stream != null) try { stream.close(); } catch (IOException ignored) {} }

    private synchronized void stopPlayback() {
        playbackGeneration.incrementAndGet(); stopped = true; paused = false;
        if (audioPlayer != null) { try { audioPlayer.stopPlaying(); } catch (Exception ignored) {} audioPlayer = null; }
        closeStream(decodedStream); decodedStream = null;
        if (channel != null) { try { channel.flush(); } catch (Exception ignored) {} channel = null; }
        if (followTask != null) { followTask.cancel(); followTask = null; }
        playing = null; djId = null;
    }

    @EventHandler public void onQuit(PlayerQuitEvent event) { if (event.getPlayer().getUniqueId().equals(djId)) stopPlayback(); searches.remove(event.getPlayer().getUniqueId()); }
    @EventHandler public void onClose(InventoryCloseEvent event) { /* playback intentionally continues after closing the menu */ }

    private final class SoundpadVoicePlugin implements VoicechatPlugin {
        @Override public String getPluginId() { return "fireon_soundpad"; }
        @Override public void initialize(VoicechatApi api) { }
        @Override public void registerEvents(EventRegistration registration) {
            registration.registerEvent(VoicechatServerStartedEvent.class, event -> {
                voiceApi = event.getVoicechat();
                VolumeCategory category = voiceApi.volumeCategoryBuilder().setId("fireon_soundpad").setName("FIREON Soundpad").setDescription("Громкость музыки FIREON Soundpad").build();
                voiceApi.registerVolumeCategory(category);
                getLogger().info("Simple Voice Chat API connected.");
            });
        }
    }

    private record Track(Path path, String fileName) {
        String displayName() { String name = path.getFileName().toString(); int dot = name.lastIndexOf('.'); return dot > 0 ? name.substring(0, dot).replace('_', ' ') : name; }
    }
    private static final class SoundpadHolder implements InventoryHolder {
        private final int page;
        private final boolean allTracks;
        private Inventory inventory;
        private SoundpadHolder(int page, boolean allTracks) { this.page = page; this.allTracks = allTracks; }
        @Override public Inventory getInventory() { return inventory; }
    }
}
