import unittest

import numpy as np

from speaker import SAMPLE_RATE, SpeakerFilter, Voices, context, levels, pieces

ME, OTHER = np.eye(192)[0], np.eye(192)[1]


def tone(seconds, amplitude):
    return (amplitude * np.sin(np.arange(int(seconds * SAMPLE_RATE)) * 0.3)).astype(np.float32)


class VoicesTests(unittest.TestCase):
    def test_everything_is_kept_until_a_voice_has_enough_speech(self):
        voices = Voices(min_seconds=4)
        for _ in range(2):
            self.assertEqual(voices.judge(OTHER, -40, 1.5), (True, None))
        self.assertIsNone(voices.owner())

    def test_the_loudest_voice_is_this_person_and_others_are_dropped(self):
        voices = Voices(min_seconds=3)
        for _ in range(3):
            voices.judge(ME, -20, 1.5)
            voices.judge(OTHER, -32, 1.5)
        keep, similarity = voices.judge(OTHER, -32, 1.5)
        self.assertFalse(keep)
        self.assertAlmostEqual(similarity, 0)
        self.assertTrue(voices.judge(ME + 0.2 * OTHER, -22, 1.5)[0])

    def test_a_voice_louder_than_the_learned_one_is_kept_and_takes_over(self):
        voices = Voices(min_seconds=3)
        for _ in range(3):
            voices.judge(OTHER, -35, 1.5)  # someone across the room talks first
        for _ in range(3):
            self.assertTrue(voices.judge(ME, -20, 1.5)[0], 'this person, much louder, is never dropped')
        self.assertFalse(voices.judge(OTHER, -35, 1.5)[0])

    def test_a_voice_as_loud_as_this_person_does_not_take_over(self):
        voices = Voices(min_seconds=3)
        for _ in range(3):
            voices.judge(ME, -20, 1.5, dips=14)
        owner = voices.owner()
        for _ in range(10):
            self.assertFalse(voices.judge(OTHER, -19, 1.5, dips=10)[0], 'someone close by, slightly louder but with more echo')
        self.assertIs(voices.owner(), owner)

    def test_the_clearer_voice_wins_when_both_are_equally_loud(self):
        voices = Voices(min_seconds=3)
        for _ in range(3):
            voices.judge(OTHER, -20, 1.5, dips=8)  # echoey, from across the room, but heard first
        for _ in range(3):
            voices.judge(ME, -20, 1.5, dips=16)
        self.assertGreater(voices.owner()['sum'] @ ME, 0.9)

    def test_the_group_count_stays_bounded(self):
        voices = Voices(max_groups=4, min_seconds=2)
        for _ in range(3):
            voices.judge(ME, -20, 1.0)
        for i in range(2, 12):
            voices.judge(np.eye(192)[i], -30, 0.5 + i / 100)
        self.assertEqual(len(voices.groups), 4)
        self.assertIs(voices.owner(), voices.groups[0], 'this person\'s voice is never the one forgotten')


class FilterTests(unittest.TestCase):
    def test_other_voices_are_silenced_and_a_window_of_only_them_is_skipped(self):
        me, other = tone(1.5, 0.3), tone(1.5, 0.05)
        speaker = SpeakerFilter(lambda x: ME if np.abs(x).max() > 0.2 else OTHER, min_seconds=2)
        regions = [{'start': 0, 'end': len(me)}]
        for _ in range(2):
            speaker.apply(me, regions, 'a')
        self.assertEqual(speaker.apply(other, regions, 'a'), (None, 1.5))
        mixed = np.concatenate([me, tone(1, 0.01), other])  # quiet leftovers of the other voice between the two
        kept, dropped = speaker.apply(mixed, [{'start': 0, 'end': len(me)}, {'start': len(me) + SAMPLE_RATE, 'end': len(mixed)}], 'a')
        self.assertEqual(dropped, 1.5)
        self.assertAlmostEqual(float(np.abs(kept[:len(me) - 200] - me[:-200]).max()), 0, places=5)
        self.assertLess(float(np.abs(kept[len(me) + int(0.2 * SAMPLE_RATE) + 100:]).max()), 1e-6, 'all but 0.2 s around my speech is silenced')

    def test_a_sliver_of_my_speech_next_to_another_voice_is_left_to_the_neighbouring_window(self):
        me, other = tone(1.5, 0.3), tone(1.5, 0.05)
        speaker = SpeakerFilter(lambda x: ME if np.abs(x).max() > 0.2 else OTHER, min_seconds=2)
        for _ in range(2):
            speaker.apply(me, [{'start': 0, 'end': len(me)}], 'a')
        sliver = np.concatenate([tone(3, 0.05), tone(0.5, 0.3), np.zeros(8000, dtype=np.float32)])
        self.assertEqual(speaker.apply(sliver, [{'start': 0, 'end': 48000}, {'start': 48000, 'end': 56000}], 'a')[0], None)
        middle = np.concatenate([tone(1.5, 0.05), tone(0.5, 0.3), tone(1.5, 0.05), np.zeros(8000, dtype=np.float32)])
        kept, _ = speaker.apply(middle, [{'start': 0, 'end': 24000}, {'start': 24000, 'end': 32000}, {'start': 32000, 'end': 56000}], 'a')
        self.assertIsNotNone(kept, 'a short answer in the middle of a window is still recognized')

    def test_a_new_transcription_learns_the_voice_again(self):
        speaker = SpeakerFilter(lambda x: OTHER, min_seconds=1)
        clip = tone(1.5, 0.3)
        speaker.apply(clip, [{'start': 0, 'end': len(clip)}], 'a')
        self.assertIsNotNone(speaker.voices.owner())
        speaker.apply(clip, [{'start': 0, 'end': len(clip)}], 'b')
        self.assertEqual(len(speaker.voices.groups), 1)


class PieceTests(unittest.TestCase):
    def test_regions_join_across_short_gaps_and_split_into_short_pieces(self):
        regions = [{'start': 0, 'end': 16000}, {'start': 18000, 'end': 64000}, {'start': 80000, 'end': 84000}]
        self.assertEqual(pieces(regions, 96000), [(0, 21333), (21333, 42667), (42667, 64000), (80000, 84000)])

    def test_short_pieces_are_fingerprinted_with_the_audio_around_them(self):
        self.assertEqual(context(80000, 84000, 96000), (75600, 88400))
        self.assertEqual(context(0, 4000, 96000), (0, 12800))
        self.assertEqual(context(0, 4000, 6000), (0, 6000))

    def test_level_is_the_loud_part_in_dbfs_and_dips_the_quiet_moments_below_it(self):
        level, dips = levels(np.full(16000, 0.1))
        self.assertAlmostEqual(level, -20, places=3)
        self.assertAlmostEqual(dips, 0, places=3)
        syllables = np.concatenate([np.full(3200, 0.1), np.full(3200, 0.001)] * 5)
        self.assertAlmostEqual(levels(syllables)[1], 40, places=1)
        self.assertEqual(levels(np.zeros(100)), (-120.0, 0.0))


if __name__ == '__main__':
    unittest.main()
