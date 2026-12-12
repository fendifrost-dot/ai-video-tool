set -e
R=/Users/workhard/avt_work/meditate_2026-11-26; T="/Volumes/T7/MEDITATE AVT /PERFORMANCE SHOTS/IMG_6547.MOV"; C=$R/rap/C3
ff(){ ffmpeg -v error -y "$@"; }
ff -i "$T" -vf "select='eq(n\,1089)'" -frames:v 1 -fps_mode passthrough s0_raw4k.png
cp $C/take_pillow/f_0041.png s0b_take_pillow.png
cp $C/beeble/passes/Source/$(ls $C/beeble/passes/Source | sed -n 41p) s1_beeble_source.png
cp $C/static_fg_d1/f_0041.png s2_placed_graded.png
cp $C/fg4k_d1/f_0041.png s3_blender_fgcard.png
ff -i $C/comp_d1.mp4 -vf "select='eq(n\,40)'" -frames:v 1 -fps_mode passthrough s4a_comp_d1.png
ff -i $C/C3_terrace_d1.mp4 -vf "select='eq(n\,40)'" -frames:v 1 -fps_mode passthrough s4_terrace4k.png
ff -i $C/C3_graded_d1_song_720.mp4 -vf "select='eq(n\,40)'" -frames:v 1 -fps_mode passthrough s5_graded720.png
ff -i $R/renders_reseq_2026-12-05/meditate_reseq_previz_mapv5_720p.mp4 -vf "select='eq(n\,654)'" -frames:v 1 -fps_mode passthrough s6_previz.png
ff -i $R/renders_reseq_2026-12-05/meditate_reseq_previz_mapv5_720p.mp4 -vf "select='eq(n\,2300)'" -frames:v 1 -fps_mode passthrough s7_previz_raw6548_E.png
ff -ss 2 -i $R/fight_gen/h1/dl_try2/H1_try2_2e23ad4d.mp4 -frames:v 1 b1_H1_hisfight.png
ff -ss 3.0 -i /Volumes/T7/_avt_work/meditate_2026-11-26/gate/g5/G5_1e633222.mp4 -frames:v 1 b2_G5_courtyard.png
ff -ss 4 -i $R/renders_perfmatch_2026-12-04/ending_graded_v4_zoomout_continuous.mp4 -frames:v 1 b3_ending_X1.png
ls -la
