package com.code.acklet.wmremover;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "wm_saved_marks")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WmSavedMarkEntity {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(name = "mask_png", nullable = false)
    private byte[] maskPng;

    @Column(name = "template_png", nullable = false)
    private byte[] templatePng;

    @Column(name = "fingerprint_hash", nullable = false, length = 64)
    private String fingerprintHash;

    @Column(name = "fingerprint_dhash", nullable = false, length = 32)
    private String fingerprintDhash;

    @Column(name = "bbox_x", nullable = false)
    private int bboxX;

    @Column(name = "bbox_y", nullable = false)
    private int bboxY;

    @Column(name = "bbox_w", nullable = false)
    private int bboxW;

    @Column(name = "bbox_h", nullable = false)
    private int bboxH;

    @Column(name = "source_w", nullable = false)
    private int sourceW;

    @Column(name = "source_h", nullable = false)
    private int sourceH;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
